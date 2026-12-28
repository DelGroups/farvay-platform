import { eq } from 'drizzle-orm';
import type { Db } from './db';
import { booking, hotelBooking, priceRequest, ticketOrder, transferRequest } from './db/schema';
import { record } from './events';

/**
 * A guest (booked without an email code) signs in later: everything they booked becomes part of
 * their real account, then the guest account is removed. Bookings keep their own history.
 */
export async function moveGuestData(db: Db, guestId: string, userId: string) {
  await db.transaction(async (tx) => {
    const hotels = await tx.update(hotelBooking).set({ customerId: userId }).where(eq(hotelBooking.customerId, guestId)).returning({ id: hotelBooking.id });
    for (const h of hotels) await record(tx, 'hotel_booking', h.id, 'booking.joined_account', `user:${userId}`, { from: `guest:${guestId}` });
    const trips = await tx.update(booking).set({ customerId: userId }).where(eq(booking.customerId, guestId)).returning({ id: booking.id });
    for (const b of trips) await record(tx, 'booking', b.id, 'booking.joined_account', `user:${userId}`, { from: `guest:${guestId}` });
    const tickets = await tx.update(ticketOrder).set({ customerId: userId }).where(eq(ticketOrder.customerId, guestId)).returning({ id: ticketOrder.id });
    for (const t of tickets) await record(tx, 'ticket_order', t.id, 'order.joined_account', `user:${userId}`, { from: `guest:${guestId}` });
    await tx.update(transferRequest).set({ customerId: userId }).where(eq(transferRequest.customerId, guestId));
    await tx.update(priceRequest).set({ customerId: userId }).where(eq(priceRequest.customerId, guestId));
  });
}
