import { and, eq, inArray } from 'drizzle-orm';
import { pushTo } from '../push';
import { SITE_URL } from '@/lib/site';
import type { Db } from '../db';
import { booking, serviceText, transferRequest } from '../db/schema';
import { record } from '../events';
import { newId } from '../ids';
import { travellerRide } from '../partner/ride';
import { cityOf } from '@/lib/destinations';

/*
 * Service-day text messages (ADR 0020; Del 2026-12-24: SMS and push on the day of the service).
 * Only about a trip the traveller booked, to the phone they gave for it; never advertising. One message per step per
 * booking, so a repeated step never sends twice. A message is sent after the change is saved: a failed text is
 * recorded and never undoes the change. No SMS company is chosen yet, so the stand-in keeps the message without
 * sending it ("stand_in"); with SMS_PROVIDER and its key it is sent for real.
 * The phone number is not copied into the message row: it is read from the booking when sending, and only its last
 * two digits are kept, so deleting the booking's contact data leaves no number behind.
 */
export type TextKind = 'ride_assigned' | 'ride_on_way' | 'ride_arrived';

export interface SmsProvider {
  readonly name: string;
  send(to: string, text: string): Promise<{ id: string }>;
}

/** The stand-in: nothing leaves the server. */
const standIn: SmsProvider = {
  name: 'stand_in',
  async send() {
    return { id: `stand-in-${newId()}` };
  },
};

export function smsProvider(): SmsProvider {
  const which = process.env.SMS_PROVIDER;
  if (!which) return standIn;
  // A real company is added here once Del picks one (keys-needed.md). Until then a set value is a mistake: say so.
  throw new Error(`SMS provider "${which}" is not built yet`);
}

/** A phone number the way SMS companies take it: + and digits only. */
export function toE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw.replace(/[^\d+]/g, '');
  // A local Azerbaijani number (050 123 45 67) gets the country code; any other number must say its own.
  const n = d.startsWith('+') ? d : d.startsWith('00') ? `+${d.slice(2)}` : /^0\d{9}$/.test(d) ? `+994${d.slice(1)}` : null;
  return n && /^\+\d{8,15}$/.test(n) ? n : null;
}

const bakuTime = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: cityOf().zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);

/**
 * Names and plates are typed by the company and go out under Ride2Room's name, so only plain words pass: no links,
 * no phone numbers, no emails, only letters, digits, spaces and . , - ' (anything else is dropped), at most 40 characters.
 */
export function plain(raw: string): string {
  return raw
    .replace(/(https?:\/\/|www\.)\S*/gi, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\S*\p{L}\.\p{L}\S*/gu, ' ') // any bare domain (a dot between letters); "Elvin M." stays
    .replace(/\+?\d[\d\s().-]{6,}\d/g, ' ')
    .replace(/[^\p{L}\p{N} .,'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/** The words of each message: short, plain, in English, with no price and no code (the code stays on the trip page). */
async function words(db: Db, kind: TextKind, b: typeof booking.$inferSelect) {
  const r = await travellerRide(db, b.id);
  if (!r) return null;
  const [rq] = await db.select({ at: transferRequest.pickupAt }).from(transferRequest).where(eq(transferRequest.id, b.requestId));
  const car = plain(`${r.car.model.split(',')[0]} ${r.car.plate}`);
  const driver = plain(r.driver) || 'Your driver';
  const page = `${SITE_URL}/account#trips`;
  if (kind === 'ride_assigned') return `Ride2Room ${b.ref}: your driver for ${rq ? bakuTime(rq.at) : 'your ride'} is ${driver}, ${car}. Your code for the driver is on your trip page: ${page}`;
  if (kind === 'ride_on_way') return `Ride2Room ${b.ref}: ${driver} is on the way in the ${car}.`;
  return `Ride2Room ${b.ref}: ${driver} is here, ${car}. Show your code from the trip page: ${page}`;
}

/** Sends one service text for a ride step, at most once per booking and kind. Never throws. */
export async function rideText(db: Db, bookingId: string, kind: TextKind): Promise<void> {
  try {
    const [b] = await db.select().from(booking).where(eq(booking.id, bookingId));
    const to = toE164(b?.passengerPhone);
    if (!b || !to || b.status !== 'paid') return;
    const text = await words(db, kind, b);
    if (!text) return;
    const id = newId();
    // One per booking and kind: a second step call finds the row and stops.
    const [row] = await db
      .insert(serviceText)
      .values({ id, bookingId, kind, toEnding: to.slice(-2), text, provider: smsProvider().name, status: 'sending' })
      .onConflictDoNothing()
      .returning();
    if (!row) return;
    // The same words to the traveller's app, if they have it (ADR 0043).
    await pushTo(db, [b.customerId], { title: 'Your ride', body: text, url: `/account#trip-${b.id}` });
    try {
      const sent = await smsProvider().send(to, text);
      const status = smsProvider().name === 'stand_in' ? 'stand_in' : 'sent';
      await db.update(serviceText).set({ status, providerId: sent.id, sentAt: new Date() }).where(eq(serviceText.id, id));
      await record(db, 'booking', bookingId, `booking.text_${status}`, 'system', { kind });
    } catch (e) {
      await db.update(serviceText).set({ status: 'failed' }).where(and(eq(serviceText.id, id), eq(serviceText.status, 'sending')));
      await record(db, 'booking', bookingId, 'booking.text_failed', 'system', { kind, why: String((e as Error).message).replace(/\d/g, '#').slice(0, 120) });
    }
  } catch (e) {
    console.error('[sms] service text not made', (e as Error).message);
  }
}

/** What the traveller's own export shows: which texts were made for their bookings. */
export async function textsFor(db: Db, bookingIds: string[]) {
  if (!bookingIds.length) return [];
  return db
    .select({ booking: serviceText.bookingId, kind: serviceText.kind, text: serviceText.text, status: serviceText.status, at: serviceText.createdAt })
    .from(serviceText)
    .where(inArray(serviceText.bookingId, bookingIds));
}
