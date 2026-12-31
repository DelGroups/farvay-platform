import { expect, test, type APIRequestContext } from '@playwright/test';

// The airport car added to a hotel stay (ADR 0015): paid with the stay at the fixed airport price, booked as a ride once
// the stay is confirmed, and cancelled with it. Another traveller cannot see the ride.
test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'API tests run once');

const key = () => `hotel-car-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const day = (n: number) => new Date(Date.now() + 4 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

async function signIn(request: APIRequestContext, email: string) {
  expect((await request.post('/api/auth/email-otp/send-verification-otp', { data: { email, type: 'sign-in' } })).status()).toBe(200);
  const res = await request.post('/api/auth/sign-in/email-otp', { data: { email, otp: '123456' } });
  expect(res.status(), await res.text()).toBe(200);
}
const press = (request: APIRequestContext, paymentId: string, outcome: string) => request.post(`/pay/sandbox/${paymentId}`, { form: { outcome }, maxRedirects: 0 });

test('a stay with the airport car: one payment, a ride once confirmed, both cancelled together', async ({ playwright, baseURL }) => {
  const ctx = (ip: string) => playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip, origin: baseURL! } });
  const guest = await ctx('198.51.100.81');
  const other = await ctx('198.51.100.82');
  await signIn(guest, `car-guest-${Date.now()}@example.com`);
  await signIn(other, `car-other-${Date.now()}@example.com`);

  const stay = { checkIn: day(25), checkOut: day(27), adults: 2, childAges: [] as number[], rooms: 1 };
  const post = (data: Record<string, unknown>) =>
    guest.post('/api/v1/hotels/bookings', { headers: { 'Idempotency-Key': key() }, data: { stay, guestName: 'Maya Klein', hotelId: 'fountain', room: 'double', rate: 'flex', ...data } });

  // A flight number is needed, in a usual shape.
  expect((await post({ airportCar: { flight: 'not a flight', luggage: { cabin: 0, medium: 0, large: 0, xl: 0 } } })).status()).toBe(422);

  // Fountain confirms at once: the room and the car (a car for 2 people, 28 AZN) are taken in one payment.
  const bags = { cabin: 1, medium: 0, large: 2, xl: 0 };
  // Every bag is stated by size; luggage that cannot fit the car is refused.
  expect((await post({ airportCar: { flight: 'J2 8' } })).status()).toBe(422);
  const tooMuch = await post({ airportCar: { flight: 'J2 8', luggage: { cabin: 0, medium: 0, large: 0, xl: 3 } } });
  expect(tooMuch.status()).toBe(422);
  expect((await tooMuch.json()).error.code).toBe('over_capacity');
  const r = await post({ airportCar: { flight: 'j2 8', luggage: bags } });
  expect(r.status(), await r.text()).toBe(201);
  const b = await r.json();
  expect(b.payment.kind).toBe('charge');
  expect(b.booking.airportCar).toMatchObject({ car: 'sedan', total: 28, flight: 'J28', luggage: { ...bags, special: [] }, rideBookingId: null });
  expect(b.payment.amount ?? b.payment.amountMinor / 100).toBe(b.booking.total + 28);
  await press(guest, b.payment.id, 'succeeded');

  const after = (await (await guest.get(`/api/v1/hotels/bookings/${b.booking.id}`)).json()).booking;
  expect(after.status).toBe('confirmed');
  const rideId = after.airportCar.rideBookingId;
  expect(rideId).toBeTruthy();

  // The ride is the traveller's own, paid, from the airport to the hotel, and follows the flight.
  const ride = await guest.get(`/api/v1/bookings/${rideId}`);
  expect(ride.status(), await ride.text()).toBe(200);
  const rj = JSON.stringify(await ride.json());
  expect(rj).toContain('paid');
  expect(rj).toContain('Fountain Street Hotel');
  expect(rj).toContain('J28');
  expect(rj).toMatch(/"large":2/);
  // The car is paid with the stay, so it is cancelled with the stay, not alone.
  const alone = await guest.post(`/api/v1/bookings/${rideId}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(alone.status()).toBe(409);
  expect((await alone.json()).error.code).toBe('cancel_with_stay');
  // Another traveller cannot see it.
  expect((await other.get(`/api/v1/bookings/${rideId}`)).status()).toBe(404);

  // Cancelled long before the stay: room and car money back, and the ride is cancelled too.
  const c = await guest.post(`/api/v1/hotels/bookings/${b.booking.id}/cancel`, { headers: { 'Idempotency-Key': key() } });
  expect(c.status(), await c.text()).toBe(200);
  expect((await c.json()).refund).toBe(b.booking.total + 28);
  expect(JSON.stringify(await (await guest.get(`/api/v1/bookings/${rideId}`)).json())).toContain('cancelled');

  // Five people need a van (45 AZN); more than seven cannot take the car.
  const van = await post({ stay: { ...stay, adults: 4, childAges: [8], rooms: 2 }, room: 'double', airportCar: { flight: 'TK 334', luggage: bags } });
  if (van.status() === 201) expect((await van.json()).booking.airportCar).toMatchObject({ car: 'van', total: 45 });
  else expect((await van.json()).error.code).toBe('room_not_available');
  const many = await post({ stay: { ...stay, adults: 8, rooms: 4 }, airportCar: { flight: 'TK 334', luggage: bags } });
  expect([422]).toContain(many.status());
});
