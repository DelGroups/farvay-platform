import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

const id = () => text('id').primaryKey();
const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

/* ---------- Sign-in (tables Better Auth expects) ---------- */

export const user = pgTable('user', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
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
  name: text('name').notNull(),
  service: text('service').notNull(), // transfer | hotel | ticket
  rating: integer('rating_x10'), // 4.8 -> 48
  reviews: integer('reviews').notNull().default(0),
  /** Sample companies stand in until real providers join. Never shown as real. */
  sample: boolean('sample').notNull().default(false),
  createdAt: created(),
});

/* ---------- Transfers ---------- */

export const transferRequest = pgTable(
  'transfer_request',
  {
    id: id(),
    ref: text('ref').notNull().unique(), // short code the customer sees, e.g. FV-7K2Q9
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
    childSeats: jsonb('child_seats').$type<{ baby: number; toddler: number; booster: number }>().notNull(),
    needs: jsonb('needs').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    flight: text('flight'),
    note: text('note'),
    offersCloseAt: timestamp('offers_close_at', { withTimezone: true }).notNull(),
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
    createdAt: created(),
  },
  (t) => [index('offer_request').on(t.requestId)],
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
  status: text('status').notNull(), // pending | succeeded | failed | refunded
  createdAt: created(),
});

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
