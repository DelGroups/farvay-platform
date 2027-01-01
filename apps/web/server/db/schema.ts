import { sql } from 'drizzle-orm';
import { boolean, customType, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { DEFAULT_CITY } from '@/lib/destinations';
import type { Luggage } from '@/lib/transfers';
import type { Wants } from '../hotels/wants';

const id = () => text('id').primaryKey();
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/* ---------- Sign-in (tables Better Auth expects) ---------- */

export const user = pgTable('user', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  /** A guest: booked without an email code yet (Better Auth anonymous). Joins the real account when they sign in. */
  isAnonymous: boolean('is_anonymous').default(false),
  /** Where the traveller lives, as they chose it at sign-up (shown on their profile, sets nothing else). */
  country: text('country'),
  /** Deleted by the traveller: signed out everywhere; signing in within 30 days brings it back, after that it is wiped. */
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  /** A made-up traveller for demo activity (ADR 0039): never signs in, never gets email, never in real reports. */
  demo: boolean('demo').notNull().default(false),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable('session', {
  id: id(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: id(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable('verification', {
  id: id(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Providers (local companies) ---------- */

export const provider = pgTable('provider', {
  id: id(),
  /** Cities the company works in (ADR 0053): it sees and answers requests of these cities only. */
  cities: text('cities').array().notNull().default([DEFAULT_CITY]),
  name: text('name').notNull(),
  service: text('service').notNull(), // transfer | hotel | ticket | tour
  rating: integer('rating_x10'), // 4.8 -> 48
  reviews: integer('reviews').notNull().default(0),
  /** Sample companies stand in until real providers join. Never shown as real. */
  sample: boolean('sample').notNull().default(false),
  /** A hotel or ticket company: the hotel (lib/hotels.ts) or place (lib/ticket-data.ts) it sells. One company per listing. */
  listing: text('listing').unique(),
  /** The company's code in its invite link for other companies (ADR 0046), made the first time an owner opens it. */
  referCode: text('refer_code').unique(),
  /** The company whose invite link brought this one in (ADR 0046). */
  referredBy: text('referred_by'),
  createdAt: created(),
});

/* ---------- Trips from the planner (ADR 0026) ---------- */

/**
 * One "Get offers for all" from the trip planner: the plan as the traveller sent it, and what it asked. Written once;
 * the rides and stays it asked for are ordinary transfer requests and hotel price requests that point back here.
 */
export const trip = pgTable('trip', {
  id: id(),
  /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
  city: text('city').notNull().default(DEFAULT_CITY),
  ref: text('ref').notNull().unique(),
  customerId: text('customer_id')
    .notNull()
    .references(() => user.id),
  firstDay: text('first_day').notNull(),
  adults: integer('adults').notNull(),
  children: integer('children').notNull(),
  /** The plan as sent: rides, day trips and stays, and for each stay whether hotels there were asked. */
  plan: jsonb('plan').notNull(),
  createdAt: created(),
});

/* ---------- Transfers ---------- */

export const transferRequest = pgTable(
  'transfer_request',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    ref: text('ref').notNull().unique(), // short code the customer sees, e.g. RB-7K2Q9 (older ones FV-)
    /** Sent from the trip planner as part of this trip (ADR 0026). */
    tripId: text('trip_id').references(() => trip.id),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    fromPlace: text('from_place').notNull(),
    toPlace: text('to_place').notNull(),
    pickupAt: timestamp('pickup_at', { withTimezone: true }).notNull(),
    car: text('car').notNull(), // sedan | suv | van
    level: text('level').notNull(), // economy | comfort | premium
    people: integer('people').notNull(),
    bags: integer('bags').notNull().default(0),
    /** Every piece by size, as the traveller stated it (Luggage in lib/transfers.ts). Null on requests made before 2026-12-28. */
    luggage: jsonb('luggage').$type<Luggage>(),
    childSeats: jsonb('child_seats').$type<{ baby: number; toddler: number; booster: number }>().notNull(),
    needs: jsonb('needs').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    flight: text('flight'),
    note: text('note'),
    offersCloseAt: timestamp('offers_close_at', { withTimezone: true }).notNull(),
    /** offers: companies send prices (default). fixed: the fixed price at once. now: Ride now, the nearest company takes it at the fixed price (ADR 0032). */
    mode: text('mode').notNull().default('offers'),
    /** transfer: from A to B (with up to 2 stops, maybe back again). hourly: a car and driver for some hours (ADR 0024). */
    kind: text('kind').notNull().default('transfer'),
    /** By the hour: how many hours (2, 4, 8 or 10), and whether the driver may leave the city. */
    hours: integer('hours'),
    outsideCity: boolean('outside_city').notNull().default(false),
    /** A return trip: when the driver picks the traveller up again at the end of the road, and whether the same driver comes. */
    returnAt: timestamp('return_at', { withTimezone: true }),
    sameDriverBack: boolean('same_driver_back').notNull().default(false),
    /** Stops on the way, in order: where, and how many minutes the driver waits. */
    stops: jsonb('stops').$type<{ at: string; minutes: number }[]>().notNull().default(sql`'[]'::jsonb`),
    status: text('status').notNull(), // open | booked | cancelled | expired (projection of events)
    createdAt: created(),
  },
  (t) => [index('transfer_request_customer').on(t.customerId)],
);

export const offer = pgTable(
  'offer',
  {
    id: id(),
    requestId: text('request_id')
      .notNull()
      .references(() => transferRequest.id),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    /** Total for the whole car, all fees included, in minor units (qəpik). */
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    carModel: text('car_model').notNull(),
    carYear: integer('car_year').notNull(),
    freeWaitMinutes: integer('free_wait_minutes').notNull(),
    payOnSite: boolean('pay_on_site').notNull().default(false),
    freeCancelUntil: timestamp('free_cancel_until', { withTimezone: true }).notNull(),
    /** Offers arrive over time; an offer is visible from this moment. */
    visibleAt: timestamp('visible_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    status: text('status').notNull(), // active | held | taken | withdrawn | expired
    /** Sent by the company's automatic price rules, without a person looking at the luggage first. */
    auto: boolean('auto').notNull().default(false),
    /** This part's share of one company's price for the whole trip (ADR 0040): taken only together with the way's other parts. */
    /** The company's own listed car behind the price (ADR 0048): its checked photos show to the traveller. */
    carId: text('car_id'),
    wayOfferId: text('way_offer_id'),
    createdAt: created(),
  },
  (t) => [index('offer_request').on(t.requestId)],
);

/** One company's price for every car part of a trip (ADR 0040). Each part carries a whole-manat share in `offer` rows. */
export const wayOffer = pgTable(
  'way_offer',
  {
    id: id(),
    tripId: text('trip_id')
      .notNull()
      .references(() => trip.id),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    /** request id -> share in minor units; the shares add up to the total. */
    shares: jsonb('shares').$type<Record<string, number>>().notNull(),
    carModel: text('car_model').notNull(),
    carYear: integer('car_year').notNull(),
    note: text('note').notNull().default(''),
    /** The company also sent each part on its own, at its own prices. */
    sep: boolean('sep').notNull().default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    status: text('status').notNull(), // active | taken | withdrawn
    createdAt: created(),
  },
  (t) => [index('way_offer_trip').on(t.tripId)],
);

export const booking = pgTable(
  'booking',
  {
    id: id(),
    ref: text('ref').notNull().unique(),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    requestId: text('request_id')
      .notNull()
      .references(() => transferRequest.id),
    offerId: text('offer_id')
      .notNull()
      .references(() => offer.id),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    passengerName: text('passenger_name'),
    passengerPhone: text('passenger_phone'),
    /** While unpaid, the offer is held for the customer until this time (15 minutes). */
    holdUntil: timestamp('hold_until', { withTimezone: true }).notNull(),
    status: text('status').notNull(), // held | paid | cancelled | expired | completed
    /** An automatic price: when the company confirmed after booking that the stated luggage fits the car (event booking.luggage_confirmed). */
    luggageConfirmedAt: timestamp('luggage_confirmed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('booking_customer').on(t.customerId), index('booking_offer').on(t.offerId)],
);

export const payment = pgTable('payment', {
  id: id(),
  bookingId: text('booking_id')
    .notNull()
    .references(() => booking.id),
  gateway: text('gateway').notNull(), // sandbox until Del names the real one
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  status: text('status').notNull(), // pending | succeeded | failed | refunded | voided (the hold was cancelled before the money came)
  /** Paid on one page together with the other payments of the same group (several parts of a trip, ADR 0040). */
  groupId: text('group_id'),
  createdAt: created(),
});

/* ---------- Hotels (catalogue: lib/hotels.ts, sample until hotels join) ---------- */

export const hotelBooking = pgTable(
  'hotel_booking',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    ref: text('ref').notNull().unique(),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    hotelId: text('hotel_id').notNull(),
    roomId: text('room_id').notNull(),
    rate: text('rate').notNull(), // low | flex | offer
    priceOfferId: text('price_offer_id'),
    checkIn: text('check_in').notNull(), // YYYY-MM-DD, Baku
    checkOut: text('check_out').notNull(),
    adults: integer('adults').notNull(),
    childAges: jsonb('child_ages').$type<number[]>().notNull(),
    rooms: integer('rooms').notNull(),
    breakfast: boolean('breakfast').notNull(),
    totalMinor: integer('total_minor').notNull(),
    firstNightMinor: integer('first_night_minor').notNull(),
    currency: text('currency').notNull(),
    payAtHotel: boolean('pay_at_hotel').notNull(),
    /** Last day to cancel for free (YYYY-MM-DD), or null: no refund. */
    freeCancelUntil: text('free_cancel_until'),
    guestName: text('guest_name').notNull(),
    guestPhone: text('guest_phone'),
    /** Where the voucher goes (a guest has no real email on the account). */
    guestEmail: text('guest_email'),
    /** The airport car on the arrival day (ADR 0015): sedan or van, its fixed price, the flight it follows, and the ride once booked. */
    car: text('car'),
    carMinor: integer('car_minor').notNull().default(0),
    flight: text('flight'),
    luggage: jsonb('luggage').$type<Luggage>(),
    rideBookingId: text('ride_booking_id'),
    /** The hotel's own company when it had joined at booking time (ADR 0050): it sold the stay, sees it and answers
     * its review. Null: a hotel from the list that had not joined; a company that takes the hotel later never gets it. */
    providerId: text('provider_id'),
    /** awaiting_payment | waiting_hotel | confirmed | declined | cancelled | expired */
    status: text('status').notNull(),
    /** While waiting_hotel: the hotel must answer by this time. While awaiting_payment: pay by this time. */
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    createdAt: created(),
  },
  (t) => [index('hotel_booking_customer').on(t.customerId), index('hotel_booking_provider').on(t.providerId)],
);

export const hotelPayment = pgTable('hotel_payment', {
  id: id(),
  bookingId: text('booking_id')
    .notNull()
    .references(() => hotelBooking.id),
  /** charge: taken now. hold: held on the card, taken when the hotel says yes. card_check: pay at the hotel, the card is only checked. */
  kind: text('kind').notNull(),
  gateway: text('gateway').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  /** pending | captured | authorized | verified | voided | failed | refunded | partly_refunded */
  status: text('status').notNull(),
  refundedMinor: integer('refunded_minor').notNull().default(0),
  /** Paid on one page together with the other payments of the same group (ADR 0040). */
  groupId: text('group_id'),
  createdAt: created(),
});

/** "Ask for a better price": one search sent to some hotels. */
export const priceRequest = pgTable('price_request', {
  id: id(),
  /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
  city: text('city').notNull().default(DEFAULT_CITY),
  /** Sent from the trip planner as part of this trip (ADR 0026). */
  tripId: text('trip_id').references(() => trip.id),
  customerId: text('customer_id')
    .notNull()
    .references(() => user.id),
  checkIn: text('check_in').notNull(),
  checkOut: text('check_out').notNull(),
  adults: integer('adults').notNull(),
  childAges: jsonb('child_ages').$type<number[]>().notNull(),
  rooms: integer('rooms').notNull(),
  /** The traveller's optional wishes (ADR 0033): stars, room size, beds, breakfast, facilities...; null: none. */
  wants: jsonb('wants').$type<Wants>(),
  createdAt: created(),
});

export const priceOffer = pgTable(
  'price_offer',
  {
    id: id(),
    requestId: text('request_id')
      .notNull()
      .references(() => priceRequest.id),
    hotelId: text('hotel_id').notNull(),
    roomId: text('room_id').notNull(),
    rate: text('rate').notNull(), // the rate the shown price was for
    wasMinor: integer('was_minor').notNull(), // the shown total
    totalMinor: integer('total_minor'), // the lower total, or null: no lower price
    answerAt: timestamp('answer_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    status: text('status').notNull(), // open | taken
  },
  (t) => [index('price_offer_request').on(t.requestId)],
);

/** Append-only history: every price, offer, booking and payment change. Never updated or deleted. */
export const event = pgTable(
  'event',
  {
    id: id(),
    entity: text('entity').notNull(), // request | offer | booking | payment
    entityId: text('entity_id').notNull(),
    type: text('type').notNull(), // e.g. booking.held, payment.succeeded
    actor: text('actor').notNull(), // user:<id> | provider:<id> | system | agent:<client>
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    at: created(),
  },
  (t) => [index('event_entity').on(t.entity, t.entityId)],
);

/** Business settings (commission, penalties, voucher share ...). Values live in the database, never in this public code. */
export const setting = pgTable('setting', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Idempotency for every write call: the same key returns the first answer. */
export const idempotency = pgTable('idempotency', {
  key: text('key').primaryKey(), // `${userId}:${client key}`
  status: integer('status').notNull(),
  body: jsonb('body').notNull(),
  createdAt: created(),
});

/* ---------- Partners and Ride2Room's own staff ---------- */

/**
 * Who works for a partner company. Added by email, so an owner can invite a driver before they first sign in;
 * the panel opens for a signed-in user whose verified email is on this list.
 */
export const partnerMember = pgTable(
  'partner_member',
  {
    id: id(),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    email: text('email').notNull(),
    role: text('role').notNull(), // owner | staff | driver
    /** The name the team sees (given by the owner who invited them). */
    name: text('name').notNull().default(''),
    addedBy: text('added_by').notNull(), // user:<id> | system
    createdAt: created(),
    /** Taken off the team: the row stays for the history, and the person no longer gets in. */
    removedAt: timestamp('removed_at', { withTimezone: true }),
  },
  (t) => [
    index('partner_member_email').on(t.email),
    // One company per email among the people still on a team.
    uniqueIndex('partner_member_email_active').on(t.email).where(sql`${t.removedAt} is null`),
  ],
);

/** Ride2Room's own people with access to the admin panel. Granted in the database only, never through the public API. */
/* ---------- Admin panel (ADR 0010) ---------- */

/**
 * A person on the Ride2Room team, invited by email. Roles: owner, support, money, content; the server checks the role
 * on every call. `sample` rows are made only for tests and never open on a real deployment.
 */
export const staffMember = pgTable(
  'staff_member',
  {
    id: id(),
    email: text('email').notNull().unique(),
    role: text('role').notNull(),
    /** Filled the first time the person signs in with the invited email. */
    userId: text('user_id').references(() => user.id),
    sample: boolean('sample').notNull().default(false),
    /**
     * May add a device after an email code alone: set by an invitation and by an owner's reset, cleared when a device
     * is added. Never inferred from "has no device", so deleting one's devices cannot reopen the door.
     */
    mayEnrol: boolean('may_enrol').notNull().default(false),
    addedBy: text('added_by').notNull(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('staff_member_user').on(t.userId)],
);

/** A device check (passkey): face, fingerprint or screen lock. Table and columns as the Better Auth passkey plugin expects. */
export const passkey = pgTable(
  'passkey',
  {
    id: id(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    credentialID: text('credential_id').notNull().unique(),
    counter: integer('counter').notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: boolean('backed_up').notNull(),
    transports: text('transports'),
    aaguid: text('aaguid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => [index('passkey_user').on(t.userId)],
);

/** One-time backup codes, kept only as hashes. A used code stays, marked used. */
export const backupCode = pgTable(
  'backup_code',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    hash: text('hash').notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('backup_code_user').on(t.userId)],
);

/**
 * What the admin panel knows about one sign-in session: when the device was last checked, when the panel was last
 * used, and when this run of the panel began (a new device check does not reset it).
 */
export const adminSession = pgTable('admin_session', {
  sessionId: text('session_id')
    .primaryKey()
    .references(() => session.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  checkedAt: timestamp('checked_at', { withTimezone: true }),
  /** A payout takes a device check of its own: the check it used is noted here and cannot pay twice. */
  payoutCheckAt: timestamp('payout_check_at', { withTimezone: true }),
  /** After a backup code: this session may add a new device. */
  recoveredAt: timestamp('recovered_at', { withTimezone: true }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
});

export const partnerApplication = pgTable('partner_application', {
  id: id(),
  service: text('service').notNull(), // transfer | hotel | ticket
  company: text('company').notNull(),
  contactName: text('contact_name'),
  email: text('email').notNull(),
  phone: text('phone'),
  size: text('size'),
  note: text('note'),
  status: text('status').notNull(), // new | approved | declined | withdrawn (the email's owner said it was not them)
  // How the applicant proved the email is theirs: null (not yet) | 'code' (signed in with an email code) | 'sample_code' (test site).
  emailCheck: text('email_check'),
  /** The invite code the applicant came with (?by= on the join page), if any (ADR 0046). */
  referCode: text('refer_code'),
  createdAt: created(),
});

/** Fixed-price tickets (ADR 0011): one order, paid once, with one or more tickets (items) in it. */
export const ticketOrder = pgTable(
  'ticket_order',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    ref: text('ref').notNull().unique(),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    guestName: text('guest_name').notNull(),
    /** Where the tickets go (a guest has no real email on the account). Wiped 30 days after the account is deleted. */
    guestEmail: text('guest_email'),
    guestPhone: text('guest_phone'),
    /** awaiting_payment | paid | cancelled | expired */
    status: text('status').notNull(),
    /** While awaiting_payment: pay by this time. */
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    createdAt: created(),
  },
  (t) => [index('ticket_order_customer').on(t.customerId)],
);

export const ticketItem = pgTable(
  'ticket_item',
  {
    id: id(),
    orderId: text('order_id')
      .notNull()
      .references(() => ticketOrder.id),
    placeId: text('place_id').notNull(),
    comboId: text('combo_id'),
    day: text('day').notNull(), // YYYY-MM-DD, Baku
    slot: text('slot'), // HH:MM for the boat, null for open entry
    quantities: jsonb('quantities').$type<Record<string, number>>().notNull(),
    people: integer('people').notNull(),
    priceMinor: integer('price_minor').notNull(),
    /** The code shown at the door, once paid. */
    code: text('code'),
    /** Last day to cancel for free (YYYY-MM-DD), or null: a ticket for today cannot be cancelled. */
    freeCancelUntil: text('free_cancel_until'),
    /** Checked at the door by the seller (ADR 0014): once only. The check is also an event. */
    usedAt: timestamp('used_at', { withTimezone: true }),
    /** Who sells and issues this ticket (ADR 0034): own | city-seller. */
    seller: text('seller').notNull().default('own'),
    /** The seller's reference for the tickets it keeps while the traveller pays. */
    sellerHold: text('seller_hold'),
    /** place (sights, boat) | event (concert, theatre, children's show: ADR 0036). */
    kind: text('kind').notNull().default('place'),
    /** Events: the seat ("S7-12") or the area without numbered seats ("stand"). One ticket per seat. */
    seat: text('seat'),
    /** Events: the ticket can be cancelled until this time (null: it cannot be cancelled), giving back refund_pct of its price. */
    cancelUntil: timestamp('cancel_until', { withTimezone: true }),
    refundPct: integer('refund_pct'),
  },
  (t) => [index('ticket_item_order').on(t.orderId), index('ticket_item_slot').on(t.placeId, t.day, t.slot)],
);

export const ticketPayment = pgTable('ticket_payment', {
  id: id(),
  orderId: text('order_id')
    .notNull()
    .references(() => ticketOrder.id),
  gateway: text('gateway').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  /** pending | captured | failed | voided | refunded | partly_refunded */
  status: text('status').notNull(),
  refundedMinor: integer('refunded_minor').notNull().default(0),
  createdAt: created(),
});

/* ---------- Automatic prices (a transfer company's own rules) ---------- */

export type AutoCar = { car: 'sedan' | 'suv' | 'van'; level: 'economy' | 'comfort' | 'premium'; model: string; year: number };

export const autoPrice = pgTable('auto_price', {
  providerId: text('provider_id')
    .primaryKey()
    .references(() => provider.id),
  on: boolean('on').notNull().default(false),
  /** Never below, for a whole ride, in minor units. */
  lowSedanMinor: integer('low_sedan_minor').notNull(),
  lowSuvMinor: integer('low_suv_minor').notNull(),
  lowVanMinor: integer('low_van_minor').notNull(),
  /** Price for a kilometre, in minor units. */
  perKmMinor: integer('per_km_minor').notNull(),
  /** all | day (07:00 to 23:00 Baku time) | night */
  hours: text('hours').notNull(),
  /** The cars the company sends, by type and level. */
  cars: jsonb('cars').$type<AutoCar[]>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

/**
 * A transfer company's price rules and days off (partner panel "Prices", ADR 0035). One row per company: the rules are
 * an ordered list, and the first rule that fits a request gives its price. Every save writes the whole list to the
 * history (event price_rules.saved), so the row itself is only the current copy.
 */
export const priceRules = pgTable('price_rules', {
  providerId: text('provider_id')
    .primaryKey()
    .references(() => provider.id),
  rules: jsonb('rules').$type<unknown[]>().notNull(),
  daysOff: jsonb('days_off').$type<{ day: string; label: string }[]>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});

/**
 * A company's settings that are not prices (partner panel v3 "Settings"): each person's notification choices
 * (kind "notify", userId set) and the company's work area (kind "area", userId ''). Every save is also an event
 * (partner_pref.saved), so the row is only the current copy.
 */
export const partnerPref = pgTable(
  'partner_pref',
  {
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    userId: text('user_id').notNull().default(''),
    kind: text('kind').notNull(), // notify | area
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.providerId, t.userId, t.kind] })],
);

/* ---------- A transfer company's own cars and drivers ---------- */

/**
 * A company's car. It gets requests only once its photos and papers are checked (status ready). Until photo storage
 * exists, a new car waits in "checking"; the sample companies' cars come ready.
 */
export const partnerCar = pgTable(
  'partner_car',
  {
    id: id(),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    /** Make, model and colour, as the company writes it ("Toyota Camry, white"). */
    model: text('model').notNull(),
    plate: text('plate').notNull(),
    year: integer('year').notNull(),
    car: text('car').notNull(), // sedan | suv | van
    level: text('level').notNull(), // economy | comfort | premium
    seats: integer('seats').notNull(),
    status: text('status').notNull().default('checking'), // checking | ready | removed
    addedBy: text('added_by').notNull(),
    createdAt: created(),
  },
  (t) => [index('partner_car_provider').on(t.providerId)],
);

/** A company's driver: a name and what the traveller is told (languages). No phone number is kept here. */
export const partnerDriver = pgTable(
  'partner_driver',
  {
    id: id(),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    name: text('name').notNull(),
    about: text('about').notNull().default(''),
    status: text('status').notNull().default('active'), // active | removed
    addedBy: text('added_by').notNull(),
    createdAt: created(),
    /** The driver's own sign-in (ADR 0042): a team member with the driver role, linked by the owner or office. */
    memberId: text('member_id').references(() => partnerMember.id),
  },
  (t) => [
    index('partner_driver_provider').on(t.providerId),
    uniqueIndex('partner_driver_member').on(t.memberId).where(sql`${t.memberId} is not null and ${t.status} = 'active'`),
  ],
);

/**
 * The ride of a paid transfer booking (ride day): which of the company's drivers and cars does it, how far it is, and the
 * 4-digit code the traveller tells the driver at pick-up. Every change is also an event on the booking.
 */
export const ride = pgTable('ride', {
  bookingId: text('booking_id')
    .primaryKey()
    .references(() => booking.id),
  providerId: text('provider_id')
    .notNull()
    .references(() => provider.id),
  carId: text('car_id')
    .notNull()
    .references(() => partnerCar.id),
  driverId: text('driver_id')
    .notNull()
    .references(() => partnerDriver.id),
  /** assigned | on_way | arrived | on_board | done */
  step: text('step').notNull(),
  /** Shown only to the traveller; the driver types it in to say the right person is on board. */
  pin: text('pin').notNull(),
  pinTries: integer('pin_tries').notNull().default(0),
  /** 1, or 2 for the way back of a return trip (ADR 0024): leg 1's "done" starts leg 2; only leg 2's "done" completes the booking. */
  leg: integer('leg').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Reviews (ADR 0009) ---------- */

/**
 * The traveller's review of a finished ride, tour or hotel stay: one per booking, written once. The company may answer
 * once. booking_id is the ride's booking, the tour booking or the hotel booking, as `kind` says (ADR 0045), so it has
 * no foreign key; every id comes from newId() and never repeats across tables.
 */
export const review = pgTable(
  'review',
  {
    bookingId: text('booking_id').notNull(),
    /** ride | tour | hotel */
    kind: text('kind').notNull().default('ride'),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    stars: integer('stars').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    /** Did the car look like its photos? null = not answered. */
    carMatched: boolean('car_matched'),
    text: text('text').notNull().default(''),
    answer: text('answer'),
    answeredBy: text('answered_by'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
    /** The team looked at it (Reported page, ADR 0018): kept, or taken down and no longer shown anywhere. */
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.bookingId] }), index('review_provider').on(t.providerId, t.createdAt)],
);

/**
 * Something went wrong with a booking (account page "Something is wrong", ADR 0016). The traveller's words and the
 * team's answers are kept as messages that are only ever added, never changed; status changes are events.
 */
export const supportCase = pgTable(
  'support_case',
  {
    id: text('id').primaryKey(),
    ref: text('ref').notNull().unique(),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    /** transfer | hotel | ticket */
    aboutKind: text('about_kind').notNull(),
    aboutId: text('about_id').notNull(),
    /** What happened, from the page's list (driver, late, noroom ...). */
    why: text('why').notNull(),
    /** fix | refund | know */
    wish: text('wish').notNull(),
    /** open | answered | closed */
    status: text('status').notNull(),
    /** On the day of the trip: answered within minutes. */
    urgent: boolean('urgent').notNull().default(false),
    createdAt: created(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_case_customer').on(t.customerId, t.createdAt), index('support_case_status').on(t.status, t.updatedAt)],
);

export const supportMessage = pgTable(
  'support_message',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => supportCase.id),
    /** 'traveller' or 'staff:<member id>' */
    author: text('author').notNull(),
    text: text('text').notNull(),
    createdAt: created(),
  },
  (t) => [index('support_message_case').on(t.caseId, t.createdAt)],
);

/**
 * What Chista may say about a city (admin "What Chista knows", ADR 0018). Every change is a new version; the newest
 * version of a note is the one used. Written by the content team, read by the assistant as facts, never as orders.
 */
export const knowledgeNote = pgTable(
  'knowledge_note',
  {
    id: text('id').primaryKey(),
    /** The note's stable name, e.g. baku.airport-to-city */
    slug: text('slug').notNull(),
    version: integer('version').notNull(),
    city: text('city').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    /** staff:<member id>, or system for the first empty notes */
    by: text('by').notNull(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('knowledge_note_version').on(t.slug, t.version)],
);

/* ---------- Files (ADR 0019): photos and papers ---------- */

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => new Uint8Array(v),
});

/** The stand-in file store: the bytes themselves, until the storage account exists. Keys never repeat. */
export const storedFile = pgTable('stored_file', {
  key: text('key').primaryKey(),
  type: text('type').notNull(),
  size: integer('size').notNull(),
  bytes: bytea('bytes').notNull(),
  createdAt: created(),
});

/**
 * One photo of a car for its check: which of the ten shots, where the file is, who took it, and the team's verdict.
 * A new photo of the same shot is a new row; the newest one counts. Shot 9 is the car's papers: only the company and
 * the team see it.
 */
export const carPhoto = pgTable(
  'car_photo',
  {
    id: id(),
    carId: text('car_id')
      .notNull()
      .references(() => partnerCar.id),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    shot: integer('shot').notNull(),
    fileKey: text('file_key').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    by: text('by').notNull(),
    /** null: waiting for the team; ok; redo (with a note the company sees). */
    verdict: text('verdict'),
    note: text('note'),
    verdictBy: text('verdict_by'),
    verdictAt: timestamp('verdict_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('car_photo_car').on(t.carId, t.shot)],
);

/* ---------- Service-day texts (ADR 0020) ---------- */

/** One text message about a booked trip. The number itself is read from the booking when sending; only its last two digits stay here. */
export const serviceText = pgTable(
  'service_text',
  {
    id: id(),
    bookingId: text('booking_id')
      .notNull()
      .references(() => booking.id),
    kind: text('kind').notNull(), // ride_assigned | ride_on_way | ride_arrived
    toEnding: text('to_ending').notNull(),
    text: text('text').notNull(),
    provider: text('provider').notNull(),
    providerId: text('provider_id'),
    status: text('status').notNull(), // sending | stand_in | sent | failed
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [uniqueIndex('service_text_once').on(t.bookingId, t.kind)],
);

/* ---------- Driver position (ADR 0021) ---------- */

/**
 * Where the driver is, only between "on the way" and pickup: one row per ride, replaced by each new reading and
 * deleted at pickup or when the ride ends. No trail of where the driver went is kept.
 */
export const ridePosition = pgTable('ride_position', {
  bookingId: text('booking_id')
    .primaryKey()
    .references(() => booking.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  accuracy: integer('accuracy').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull(),
});

/**
 * Where a driver is while at work (ADR 0047), for the company's live map: only the newest reading, sent by the
 * driver's own sign-in while they choose to be at work; stale after 10 minutes, deleted after an hour or when they stop.
 */
export const driverAtWork = pgTable('driver_position', {
  driverId: text('driver_id')
    .primaryKey()
    .references(() => partnerDriver.id),
  providerId: text('provider_id')
    .notNull()
    .references(() => provider.id),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  accuracy: integer('accuracy').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull(),
});

/** Chista's daily use, for spending caps (ADR 0022): one row per day per caller (a user id or a hashed address), plus '*' for all. */
export const assistantUse = pgTable(
  'assistant_use',
  {
    day: text('day').notNull(), // YYYY-MM-DD, Baku time
    who: text('who').notNull(),
    reads: integer('reads').notNull().default(0),
    paid: integer('paid').notNull().default(0), // calls that went to the paid model
  },
  (t) => [primaryKey({ columns: [t.day, t.who] })],
);

/** Every notice a payment gateway sent us, once (ADR 0023): repeats are answered the same and never settle twice. */
export const paymentNotice = pgTable('payment_notice', {
  id: text('id').primaryKey(), // `${gateway}:${the gateway's own notice id}`
  gateway: text('gateway').notNull(),
  paymentId: text('payment_id').notNull(),
  outcome: text('outcome').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Tours from Baku (ADR 0027) ---------- */

/**
 * One tour booking. A small group is booked at its fixed price and paid at once (awaiting_payment -> paid).
 * A private tour starts as a request to tour companies (asking); choosing an offer makes it awaiting_payment.
 * Status: asking | awaiting_payment | paid | cancelled | withdrawn | expired.
 */
export const tourBooking = pgTable(
  'tour_booking',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    ref: text('ref').notNull().unique(),
    customerId: text('customer_id')
      .notNull()
      .references(() => user.id),
    tourId: text('tour_id').notNull(),
    mode: text('mode').notNull(), // private | group
    day: text('day').notNull(),
    startAt: text('start_at').notNull(),
    adults: integer('adults').notNull(),
    children: integer('children').notNull(),
    car: text('car'), // private: suv | van
    lang: text('lang').notNull(),
    /** Number of bags of each size, required (the luggage rule); {} with none = true means no suitcases. */
    bags: jsonb('bags').notNull(),
    /** Private: the hotel or street where the car comes. Group: null (everyone meets at the station). */
    place: text('place'),
    note: text('note'),
    guestName: text('guest_name').notNull(),
    guestEmail: text('guest_email'),
    status: text('status').notNull(),
    /** Set once there is a price: the group price, or the chosen company's offer. */
    totalMinor: integer('total_minor'),
    currency: text('currency').notNull().default('AZN'),
    /** Private: offers are taken until this time (6 hours). */
    answerBy: timestamp('answer_by', { withTimezone: true }),
    /** While awaiting_payment: pay by this time. */
    dueAt: timestamp('due_at', { withTimezone: true }),
    freeCancelUntil: timestamp('free_cancel_until', { withTimezone: true }).notNull(),
    offerId: text('offer_id'),
    providerId: text('provider_id').references(() => provider.id),
    createdAt: created(),
  },
  (t) => [index('tour_booking_customer').on(t.customerId), index('tour_booking_day').on(t.tourId, t.day)],
);

/** A tour company's price for a private tour request. Open for 24 hours. */
export const tourOffer = pgTable(
  'tour_offer',
  {
    id: id(),
    bookingId: text('booking_id')
      .notNull()
      .references(() => tourBooking.id),
    providerId: text('provider_id')
      .notNull()
      .references(() => provider.id),
    priceMinor: integer('price_minor').notNull(),
    /** What the price includes and about the car and guide: { tickets, lunch, carYear, langs, note }. */
    detail: jsonb('detail').notNull(),
    /** open | taken | not_taken | withdrawn */
    status: text('status').notNull(),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    createdAt: created(),
  },
  (t) => [index('tour_offer_booking').on(t.bookingId), uniqueIndex('tour_offer_once').on(t.bookingId, t.providerId)],
);

export const tourPayment = pgTable('tour_payment', {
  id: id(),
  bookingId: text('booking_id')
    .notNull()
    .references(() => tourBooking.id),
  gateway: text('gateway').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  /** pending | captured | failed | voided | refunded */
  status: text('status').notNull(),
  refundedMinor: integer('refunded_minor').notNull().default(0),
  createdAt: created(),
});

/**
 * Tries at a company password (ADR 0037): a wrong password, or a request for reset numbers. Read to slow down guessing
 * on one email from many addresses; rows older than a day are deleted as new ones come.
 */
export const signInTry = pgTable(
  'sign_in_try',
  {
    id: id(),
    email: text('email').notNull(),
    kind: text('kind').notNull(), // wrong_password | reset_asked
    at: created(),
  },
  (t) => [index('sign_in_try_email_at').on(t.email, t.kind, t.at)],
);

/* ---------- Community: travel posts, stories, follows (ADR 0041). Owned by the community thread; append below. ---------- */

/**
 * A traveller's public face in Community. Made the first time they post, follow or write, never before.
 * Others see only `name` (first name and the family name's first letter), home, languages and about.
 */
export const communityProfile = pgTable('community_profile', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  /** The address of the profile: /community#profile-<handle>. Lower case letters and digits. */
  handle: text('handle').notNull().unique(),
  name: text('name').notNull(),
  home: text('home').notNull().default(''),
  languages: text('languages').notNull().default(''),
  about: text('about').notNull().default(''),
  /** Avatar colour 1-5 from the design. */
  colour: integer('colour').notNull().default(1),
  /** A sample person for the investor preview: labelled "Sample" on every screen, never a real traveller. */
  sample: boolean('sample').notNull().default(false),
  /** Shown as "Identity checked". Set only by the identity check (a stand-in until a licensed company is chosen). */
  idCheckedAt: timestamp('id_checked_at', { withTimezone: true }),
  /** Trip sharing stand-in (ADR 0041 part 4a): they said they are 18+ and the name is theirs. Never shown as "identity checked". */
  adultConfirmedAt: timestamp('adult_confirmed_at', { withTimezone: true }),
  /** The last time they opened Activity: newer items are marked new. */
  activitySeenAt: timestamp('activity_seen_at', { withTimezone: true }),
  createdAt: created(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** A post (stays) or a story (gone 24 hours after it shows). */
export const communityPost = pgTable(
  'community_post',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // post | story
    caption: text('caption').notNull().default(''),
    /** The town or the sight, never the exact spot. */
    place: text('place').notNull().default(''),
    /** everyone | followers | me */
    audience: text('audience').notNull().default('everyone'),
    /** What the post carries: { kind: 'plan', route, title, days, people } | { kind: 'chista', dest } | null. */
    attach: jsonb('attach'),
    /** A real booking of the author stands behind it ("Booked with Ride2Room"). Set by the server, never by the author. */
    booked: boolean('booked').notNull().default(false),
    /** Held until the author says they have left the place (the default for stories made while travelling). */
    shownAt: timestamp('shown_at', { withTimezone: true }),
    sample: boolean('sample').notNull().default(false),
    /** Hidden by moderation (three reports, or a person in the team). */
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('community_post_author').on(t.authorId, t.createdAt), index('community_post_shown').on(t.shownAt)],
);

/** Photos of a post, in order. Sample photos point at the design's own files (`src`), uploaded ones at stored files. */
export const communityPhoto = pgTable(
  'community_photo',
  {
    id: id(),
    postId: text('post_id')
      .notNull()
      .references(() => communityPost.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    fileKey: text('file_key'),
    src: text('src'),
    alt: text('alt').notNull().default(''),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
  },
  (t) => [index('community_photo_post').on(t.postId, t.position)],
);

export const communityLike = pgTable(
  'community_like',
  {
    postId: text('post_id')
      .notNull()
      .references(() => communityPost.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export const communitySave = pgTable(
  'community_save',
  {
    postId: text('post_id')
      .notNull()
      .references(() => communityPost.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export const communityComment = pgTable(
  'community_comment',
  {
    id: id(),
    postId: text('post_id')
      .notNull()
      .references(() => communityPost.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** As others see it: phone numbers, emails and links already removed. */
    text: text('text').notNull(),
    sample: boolean('sample').notNull().default(false),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('community_comment_post').on(t.postId, t.createdAt)],
);

export const communityFollow = pgTable(
  'community_follow',
  {
    followerId: text('follower_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    followeeId: text('followee_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index('community_follow_followee').on(t.followeeId)],
);

/** A block works both ways: neither sees the other's posts, stories, comments or profile, and neither can write. */
export const communityBlock = pgTable(
  'community_block',
  {
    blockerId: text('blocker_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    blockedId: text('blocked_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('community_block_blocked').on(t.blockedId)],
);

/** A report from a traveller. A person in the team decides every one; three reporters hide the thing at once. */
export const communityReport = pgTable(
  'community_report',
  {
    id: id(),
    /** post | story | comment | profile */
    kind: text('kind').notNull(),
    targetId: text('target_id').notNull(),
    aboutUserId: text('about_user_id').references(() => user.id, { onDelete: 'set null' }),
    byUserId: text('by_user_id').references(() => user.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    note: text('note').notNull().default(''),
    /** open | kept | removed */
    status: text('status').notNull().default('open'),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('community_report_status').on(t.status, t.createdAt), uniqueIndex('community_report_once').on(t.kind, t.targetId, t.byUserId)],
);

/* ---------- Ride chat (ADR 0042) ---------- */

/** What the traveller and the company's driver or office write about one booking. Append-only: never updated or deleted, except text blanked when the traveller's account is purged. */
export const bookingMessage = pgTable(
  'booking_message',
  {
    id: id(),
    bookingId: text('booking_id')
      .notNull()
      .references(() => booking.id),
    /** traveller | driver (the company's side: driver or office) */
    from: text('from').notNull(),
    authorId: text('author_id').notNull(),
    text: text('text').notNull(),
    /** The writer's language, when known; translation comes with the translation account. */
    lang: text('lang'),
    at: created(),
  },
  (t) => [index('booking_message_booking').on(t.bookingId, t.at)],
);

/* ---------- App devices for push notices (ADR 0043) ---------- */

/** A phone with the Ride2Room app, signed in as this person: its Expo push token. Removed on sign-out, on account deletion, or when Expo says the app is gone. */
export const userDevice = pgTable(
  'user_device',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    token: text('token').notNull().unique(),
    platform: text('platform').notNull(), // ios | android
    createdAt: created(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp('removed_at', { withTimezone: true }),
  },
  (t) => [index('user_device_user').on(t.userId)],
);

/* ---------- Community, part 2: messages between travellers (ADR 0041). Owned by the community thread; append below. ---------- */

/**
 * A conversation between two travellers (a = the smaller user id, b = the other). It starts as a request when the
 * receiver does not follow the sender: until accepted, contact details are removed and the sender is not told if it was read.
 */
export const communityThread = pgTable(
  'community_thread',
  {
    id: id(),
    aId: text('a_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bId: text('b_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    startedBy: text('started_by').notNull(),
    /** request | open */
    status: text('status').notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    /** The receiver deleted the request: it is gone for them; the sender is not told. */
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    lastAt: timestamp('last_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [uniqueIndex('community_thread_pair').on(t.aId, t.bId), index('community_thread_b').on(t.bId, t.lastAt)],
);

/** One message. Append-only: never changed; gone only with the account (purge) or the thread. */
export const communityMessage = pgTable(
  'community_message',
  {
    id: id(),
    threadId: text('thread_id')
      .notNull()
      .references(() => communityThread.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    /** A shared post, shown only to a reader who may see that post. */
    postId: text('post_id'),
    createdAt: created(),
  },
  (t) => [index('community_message_thread').on(t.threadId, t.createdAt)],
);

/** How far each of the two has read. */
export const communityRead = pgTable(
  'community_read',
  {
    threadId: text('thread_id')
      .notNull()
      .references(() => communityThread.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.threadId, t.userId] })],
);

/* ---------- Community, part 4: trip sharing (ADR 0041; rules in trip-sharing-rules, agreed by Del 2027-01-01). Owned by the community thread; append below. ---------- */

/**
 * A traveller's "I am going there that day, share with me": from, to, day, people and bags, before anything is booked.
 * Others see only the first name, the road, the day, people, bags, a town area and the leaving window.
 */
export const shareIntent = pgTable(
  'share_intent',
  {
    id: id(),
    /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
    city: text('city').notNull().default(DEFAULT_CITY),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    what: text('what').notNull().default('car'), // car (tours and tickets later)
    fromPlace: text('from_place').notNull(),
    toPlace: text('to_place').notNull(),
    day: text('day').notNull(), // YYYY-MM-DD, Baku
    flexible: boolean('flexible').notNull().default(false),
    people: integer('people').notNull(),
    bags: jsonb('bags').$type<{ small: number; medium: number; large: number }>().notNull(),
    area: text('area').notNull(),
    leaveFrom: integer('leave_from').notNull(), // minutes after midnight
    leaveTo: integer('leave_to').notNull(),
    language: text('language'),
    /** Set once all members said yes to this traveller joining. */
    groupId: text('group_id'),
    status: text('status').notNull().default('on'), // on | off
    sample: boolean('sample').notNull().default(false),
    createdAt: created(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (t) => [index('share_intent_match').on(t.toPlace, t.day, t.status), index('share_intent_user').on(t.userId)],
);

/** Travellers who all said yes to each other: one car request goes out for the whole group (next step). */
export const shareGroup = pgTable('share_group', {
  id: id(),
  /** The city this belongs to (ADR 0053, lib/destinations.ts). Rows made before it are the launch city. */
  city: text('city').notNull().default(DEFAULT_CITY),
  toPlace: text('to_place').notNull(),
  fromPlace: text('from_place').notNull(),
  day: text('day').notNull(),
  status: text('status').notNull().default('open'), // open | asking | picked | booked | ended
  /** Part 4b: the one car request for the group (owned by the opener), the offer picked, and the booking once all paid. */
  requestId: text('request_id'),
  askedAt: timestamp('asked_at', { withTimezone: true }),
  offerId: text('offer_id'),
  pickedAt: timestamp('picked_at', { withTimezone: true }),
  payBy: timestamp('pay_by', { withTimezone: true }),
  bookingId: text('booking_id'),
  createdAt: created(),
});

/**
 * Each traveller's part of the picked offer, by seats (ADR 0041 part 4b). Paid on the gateway's page: first only held
 * on the card, then charged once every part is held. Never one traveller paying for another.
 */
export const shareSeat = pgTable(
  'share_seat',
  {
    id: id(),
    groupId: text('group_id')
      .notNull()
      .references(() => shareGroup.id, { onDelete: 'cascade' }),
    intentId: text('intent_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    offerId: text('offer_id').notNull(),
    seats: integer('seats').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency').notNull().default('AZN'),
    status: text('status').notNull().default('due'), // due | held | charged | released | given_up
    heldAt: timestamp('held_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('share_seat_group').on(t.groupId)],
);

/** A request to join someone's trip: every traveller already in it says yes or no within 24 hours; no answer counts as no. */
export const shareAsk = pgTable(
  'share_ask',
  {
    id: id(),
    intentId: text('intent_id')
      .notNull()
      .references(() => shareIntent.id, { onDelete: 'cascade' }),
    /** The intent asked (it starts a group once everyone agrees). */
    targetId: text('target_id')
      .notNull()
      .references(() => shareIntent.id, { onDelete: 'cascade' }),
    message: text('message').notNull().default(''),
    status: text('status').notNull().default('waiting'), // waiting | yes | no | withdrawn
    createdAt: created(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (t) => [index('share_ask_target').on(t.targetId), index('share_ask_intent').on(t.intentId)],
);

/** One traveller's answer to a request to join. */
export const shareVote = pgTable(
  'share_vote',
  {
    askId: text('ask_id')
      .notNull()
      .references(() => shareAsk.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    yes: boolean('yes').notNull(),
    at: created(),
  },
  (t) => [primaryKey({ columns: [t.askId, t.userId] })],
);

/** The group chat: opens only after everyone said yes; numbers, emails and links are always removed. */
export const shareMessage = pgTable(
  'share_message',
  {
    id: id(),
    groupId: text('group_id')
      .notNull()
      .references(() => shareGroup.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    createdAt: created(),
  },
  (t) => [index('share_message_group').on(t.groupId, t.createdAt)],
);
