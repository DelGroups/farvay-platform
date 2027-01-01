import { sandboxCodes } from '../auth';
import { CAPACITY_SAMPLE } from '@/lib/transfers';
import { SAMPLE_TOUR_COMPANIES } from '@/lib/tours';
import { and, eq, isNull, like } from 'drizzle-orm';
import { record } from '../events';
import type { Db } from './index';
import { removeDemo } from '../demo';
import { partnerCar, partnerDriver, partnerMember, provider, setting, staffMember } from './schema';

/** Sample transfer companies, the same ones the approved transfer design shows. Marked sample everywhere. */
export const SAMPLE_TRANSFER_COMPANIES = [
  { id: 'caspian', name: 'Caspian Line', rating: 49, reviews: 212, k: { sedan: 0.93, suv: 1.04, van: 0.93 }, afterMs: 1500, car: { sedan: 'Toyota Corolla', suv: 'Kia Sorento', van: 'Mercedes-Benz Vito' }, payOnSite: true, cannot: [] },
  { id: 'comfort', name: 'Baku Comfort', rating: 47, reviews: 86, k: { sedan: 0.86, suv: 0.97, van: 0.88 }, afterMs: 3600, car: { sedan: 'Honda Civic', suv: 'Hyundai Santa Fe', van: 'Hyundai Staria' }, payOnSite: false, cannot: ['english'] },
  { id: 'abseron', name: 'Abşeron Transfer', rating: 48, reviews: 134, k: { sedan: 1.25, suv: 1.1, van: 1.07 }, afterMs: 6500, car: { sedan: 'Toyota Camry', suv: 'Toyota RAV4', van: 'Mercedes-Benz V-Class' }, payOnSite: true, cannot: ['pet'] },
  { id: 'nizami', name: 'Nizami Cars', rating: 46, reviews: 59, k: { sedan: 1.5, suv: 1.38, van: 0.98 }, afterMs: 10500, car: { sedan: 'Mercedes-Benz E-Class', suv: 'BMW X5', van: 'Mercedes-Benz Vito' }, payOnSite: true, cannot: [] },
] as const;

/** Product settings that are not business secrets. Commission and penalties are added in the database by Del, not here. */
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  // Chista's spending caps (ADR 0022): reads a day per caller, paid-model calls a day per caller and for everyone together.
  'assistant.reads_per_day': 300,
  'assistant.paid_per_day': 30,
  'assistant.paid_per_day_all': 500,
  'transfer.hold_minutes': 15,
  'transfer.free_cancel_hours': 24,
  // The trip planner (ADR 0040): prices on a trip hold 2 days; a whole-way price starts this much under the parts.
  'trip.price_hold_hours': 48,
  'trip.way_less_percent': 10,
  'transfer.free_wait_minutes.airport': 60,
  'transfer.free_wait_minutes.elsewhere': 15,
  'transfer.sample_bidders': true,
  /** A company's star rating is shown to travellers only once it has this many reviews (ADR 0025); before, "New". */
  'reviews.public_min': 5,
  /** Published people and luggage maximum per class. Sample until the researched numbers replace it. */
  'transfer.capacity': CAPACITY_SAMPLE,
  'hotel.pay_minutes': 15,
  'hotel.answer_minutes': 30,
  'hotel.better_price_hold_hours': 24,
  'hotel.sample_answers': true,
  'ticket.pay_minutes': 15,
  /** Event tickets (ADR 0036): minutes the seats are kept while the buyer types their details and pays. */
  'event.hold_minutes': 10,
  /** Tours (ADR 0027): minutes to pay, hours companies have to answer a private tour, hours an offer stays open. */
  'tour.pay_minutes': 15,
  'tour.answer_hours': 6,
  'tour.offer_hours': 24,
  'tour.sample_answers': true,
  /**
   * Automatic prices for transfer companies (ADR 0012): off | sample_only | on. On for every company that turns its own
   * rules on (Del, 2026-12-29); off stops them all at once.
   */
  'transfer.auto_price': 'on',
  // The invite reward's terms (refer.rides, refer.percent; ADR 0046) are business numbers: set in the database only.
};

/** How each sample hotel answers "ask for a better price", as in the approved design: price factor (0 = no lower price) and seconds to answer. */
export const SAMPLE_PRICE_ANSWERS: Record<string, [number, number]> = {
  fountain: [0.9, 2],
  'fig-tree': [0, 5],
  harbour: [0.86, 3],
  lantern: [0.93, 4.5],
  acacia: [0, 7],
  boulevard: [0.88, 6],
  'white-quay': [0.84, 2.6],
  'stone-gate': [0.9, 8],
  gallery: [0.87, 5.4],
  'north-wind': [0.95, 3.6],
  pier: [0, 6.6],
  caravan: [0.94, 7.4],
  'new-harbour': [0.82, 4],
};

export async function seedSamples(db: Db, opts: { companies?: boolean } = {}): Promise<void> {
  if (opts.companies !== false)
    await db
    .insert(provider)
    .values(
      SAMPLE_TRANSFER_COMPANIES.map((c) => ({
        id: c.id,
        name: c.name,
        service: 'transfer',
        rating: c.rating,
        reviews: c.reviews,
        sample: true,
      })),
    )
    .onConflictDoNothing();
  if (opts.companies !== false)
    await db
      .insert(provider)
      .values(SAMPLE_TOUR_COMPANIES.map((c) => ({ id: c.id, name: c.name, service: 'tour', rating: c.rating, reviews: c.reviews, sample: true })))
      .onConflictDoNothing();
  await seedPanelTesters(db);
  // Demo activity is removed whenever it is switched off (ADR 0039).
  if (process.env.DEMO_ACTIVITY !== '1') await removeDemo(db).catch((e) => console.error('demo removal skipped', e instanceof Error ? e.message : e));
  await db
    .insert(setting)
    .values(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })))
    .onConflictDoNothing();
}

/**
 * Test servers only: a sample company whose panel a test account may open (PARTNER_DEMO_EMAIL), and a company marked
 * real (PANEL_REAL_CHECK_EMAIL) that must stay closed while sample sign-in codes are accepted. Unset in production.
 */
async function seedPanelTesters(db: Db) {
  const demos = (process.env.PARTNER_DEMO_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const real = process.env.PANEL_REAL_CHECK_EMAIL?.trim().toLowerCase();
  if (demos.length) {
    await db.insert(provider).values({ id: 'demo-partner', name: 'Demo Transfers (sample)', service: 'transfer', sample: true }).onConflictDoNothing();
    for (const email of demos)
      await db.insert(partnerMember).values({ id: `demo-partner-${email}`, providerId: 'demo-partner', email, role: 'owner', addedBy: 'system' }).onConflictDoNothing();
    // The sample company's cars and drivers, as the approved panel shows them (the Sorento still waits for photos).
    const cars: [string, string, string, number, string, string, number, string][] = [
      ['corolla', 'Toyota Corolla, black', '10-AB-204', 2020, 'sedan', 'economy', 4, 'ready'],
      ['camry', 'Toyota Camry, white', '99-CD-518', 2022, 'sedan', 'comfort', 4, 'ready'],
      ['vito', 'Mercedes-Benz Vito, black', '77-EF-090', 2021, 'van', 'comfort', 7, 'ready'],
      ['sorento', 'Kia Sorento, grey', '10-GH-331', 2023, 'suv', 'comfort', 4, 'checking'],
    ];
    for (const [id, model, plate, year, car, level, seats, status] of cars)
      await db.insert(partnerCar).values({ id: `demo-car-${id}`, providerId: 'demo-partner', model, plate, year, car, level, seats, status, addedBy: 'system' }).onConflictDoNothing();
    for (const [id, name, about] of [['elvin', 'Elvin M.', 'Speaks English and Russian'], ['nigar', 'Nigar A.', 'Speaks English'], ['rauf', 'Rauf H.', 'Speaks Russian and Turkish']])
      await db.insert(partnerDriver).values({ id: `demo-driver-${id}`, providerId: 'demo-partner', name: name!, about: about!, addedBy: 'system' }).onConflictDoNothing();
  }
  // A sample hotel that answers within 30 minutes (North Wind Hotel) and a sample boat (the evening bay cruise), only on a
  // test server that accepts sample codes: a sample company takes its listing, which a real seller could not have then.
  const list = (v?: string) =>
    sandboxCodes()
      ? (v ?? '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      : [];
  const hotelDemos = list(process.env.PARTNER_DEMO_HOTEL_EMAIL);
  const ticketDemos = list(process.env.PARTNER_DEMO_TICKET_EMAIL);
  const tourDemos = list(process.env.PARTNER_DEMO_TOUR_EMAIL);
  const sellers = [
    ['demo-hotel', 'North Wind Hotel (sample)', 'hotel', 'north-wind', hotelDemos],
    ['demo-tickets', 'Bay Cruises Baku (sample)', 'ticket', 'bay-cruise', ticketDemos],
    ['demo-tours', 'Caspian Trails (sample)', 'tour', null, tourDemos],
  ] as const;
  for (const [id, name, service, listing, emails] of sellers) {
    if (!emails.length) continue;
    await db.insert(provider).values({ id, name, service, listing, sample: true }).onConflictDoNothing();
    for (const email of emails)
      await db.insert(partnerMember).values({ id: `${id}-${email}`, providerId: id, email, role: 'owner', addedBy: 'system' }).onConflictDoNothing();
  }
  // A demo login taken out of its setting stops working at the next start (its old row is taken off the team).
  for (const [company, list] of [['demo-partner', demos], ['demo-hotel', hotelDemos], ['demo-tickets', ticketDemos], ['demo-tours', tourDemos]] as const) {
    const stale = await db
      .select({ id: partnerMember.id, email: partnerMember.email })
      .from(partnerMember)
      .where(and(eq(partnerMember.providerId, company), like(partnerMember.id, `${company}-%`), isNull(partnerMember.removedAt)));
    for (const m of stale.filter((m) => !list.includes(m.email))) {
      await db.update(partnerMember).set({ removedAt: new Date() }).where(eq(partnerMember.id, m.id));
      await record(db, 'partner_member', m.id, 'member.removed', 'system', { reason: 'no_longer_a_demo_login' });
    }
  }
  await seedTeam(db);
  if (real) {
    await db.insert(provider).values({ id: 'real-check', name: 'Real Check Transfers', service: 'transfer', sample: false }).onConflictDoNothing();
    await db.insert(partnerMember).values({ id: 'real-check-owner', providerId: 'real-check', email: real, role: 'owner', addedBy: 'system' }).onConflictDoNothing();
  }
  // Community sample people and posts for the preview (ADR 0041), labelled Sample on the page.
  if (process.env.SAMPLE_DATA !== '0') await (await import('../community/samples')).seedCommunitySamples(db);
}

/**
 * The admin team's first owner (ADR 0010): set FIRST_OWNER_EMAIL in the server settings once. It is used only while the
 * team has no owner at all, so it can never add a second owner or bring a removed one back.
 * ADMIN_DEMO_EMAIL (tests only): sample owners that open only on a test site with sample codes, never on a real one.
 */
async function seedTeam(db: Db) {
  const first = process.env.FIRST_OWNER_EMAIL?.trim().toLowerCase();
  if (first) {
    const owners = await db.select({ id: staffMember.id }).from(staffMember).where(and(eq(staffMember.role, 'owner'), eq(staffMember.sample, false)));
    if (!owners.length)
      await db.insert(staffMember).values({ id: 'first-owner', email: first, role: 'owner', mayEnrol: true, addedBy: 'FIRST_OWNER_EMAIL' }).onConflictDoNothing();
  }
  // Test owners never exist on Vercel (live site or previews), whatever the settings say.
  if (process.env.VERCEL_ENV) return;
  const demos = (process.env.ADMIN_DEMO_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  // "email" makes a test owner; "email:support" (or money, content) a test member with that role.
  for (const [i, entry] of demos.entries()) {
    const [email, role] = entry.split(':');
    if (role && !['owner', 'support', 'money', 'content'].includes(role)) throw new Error(`ADMIN_DEMO_EMAIL: unknown role "${role}"`);
    const r = role || 'owner';
    await db.insert(staffMember).values({ id: `demo-owner-${i}`, email: email!, role: r, sample: true, mayEnrol: true, addedBy: 'system' }).onConflictDoNothing();
  }
}
