import type { Db } from './db';
import { event } from './db/schema';
import { newId } from './ids';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Writes one line of history. History is append-only: never updated, never deleted. */
export async function record(
  db: Db | Tx,
  entity:
    | 'request'
    | 'trip'
    | 'offer'
    | 'booking'
    | 'payment'
    | 'hotel_booking'
    | 'hotel_payment'
    | 'price_request'
    | 'user'
    | 'partner_application'
    | 'partner_member'
    | 'provider'
    | 'staff_member'
    | 'setting'
    | 'ticket_order'
    | 'ticket_payment'
    | 'tour_booking'
    | 'tour_payment'
    | 'tour_offer'
    | 'auto_price'
    | 'price_rules'
    | 'partner_pref'
    | 'partner_car'
    | 'partner_driver'
    | 'review'
    | 'way_offer'
    | 'booking_message'
    | 'support_case'
    | 'knowledge_note'
    | 'price_offer'
    // Community (ADR 0041)
    | 'community_post'
    | 'community_comment'
    | 'community_report'
    | 'community_profile' | 'community_thread' | 'share_intent' | 'share_ask' | 'share_group' | 'share_seat',
  entityId: string,
  type: string,
  actor: string,
  data: Record<string, unknown> = {},
) {
  await db.insert(event).values({ id: newId(), entity, entityId, type, actor, data });
}
