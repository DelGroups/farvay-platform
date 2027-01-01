import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { event, staffMember } from '../db/schema';

/**
 * The team's change log (ADR 0052): what each team member did, newest first, from the append-only events. Only the
 * action, the kind of thing and its short id are shown, never the event's details (notes, emails, amounts typed).
 * Only event types listed below are shown: add words here when the team gets a new action.
 */

const WORDS: Record<string, string> = {
  invited: 'Invited a team member',
  removed: 'Removed a team member',
  'device.reset': 'Let a team member add a new device',
  signed_out_elsewhere: 'Signed out on other devices',
  'role.changed': 'Changed a role',
  'codes.made': 'Made new backup codes',
  'codes.used': 'Signed in with a backup code',
  'codes.failed': 'Tried a wrong backup code',
  'device.added': 'Added a device',
  changed: 'Changed the rules',
  'partner_application.approved': 'Let a company in',
  'partner_application.declined': 'Said no to a company',
  'partner_member.added': 'Added a company’s first owner',
  'referral.linked': 'Linked a company to the one that invited it',
  'referral.refused': 'Dropped an invite link (same company)',
  'request.reminded': 'Reminded companies of a request',
  'request.more_time': 'Gave a request more time',
  'review.kept': 'Kept a reported review',
  'review.taken_down': 'Took a review down',
  'review.decision_undone': 'Undid a review decision',
  'knowledge_note.changed': 'Changed what Chista knows',
  'partner_car.checked_ready': 'Marked a car ready',
  'partner_car.new_photos_checked': 'Passed a car’s new photos',
  'partner_car.photo_take_again': 'Asked for a car photo again',
  'partner_car.back_to_checking': 'Sent a car back to the check',
  'support_case.answered': 'Answered a support case',
  'support_case.closed': 'Closed a support case',
  'support_case.reopened': 'Reopened a support case',
  'community_report.removed': 'Removed a reported Lobby post',
};
const THING: Record<string, string> = {
  staff_member: 'Team',
  setting: 'Rules',
  partner_application: 'Company',
  provider: 'Company',
  request: 'Request',
  review: 'Review',
  knowledge_note: 'Chista note',
  partner_car: 'Car',
  support_case: 'Case',
  community_report: 'Lobby report',
};

export async function changeLog(db: Db, sample: boolean, limit = 100) {
  // A test team sees only its own members' steps; the real team only real members' (same fence as the team list).
  const team = await db
    .select({ id: staffMember.id, email: staffMember.email, userId: staffMember.userId })
    .from(staffMember)
    .where(eq(staffMember.sample, sample));
  // Team actions are recorded as staff:<member> or, for sign-in and team steps, as the member's own user id.
  const who = new Map<string, string>();
  for (const m of team) {
    const name = m.email.split('@')[0]!.replace(/[._-]+/g, ' ');
    who.set(`staff:${m.id}`, name);
    if (m.userId) who.set(m.userId, name);
  }
  if (!who.size) return { changes: [] };
  const rows = await db
    .select({ id: event.id, entity: event.entity, entityId: event.entityId, type: event.type, actor: event.actor, at: event.at })
    .from(event)
    // Only team actions with words: a member's own account never brings its travel into the log.
    .where(and(inArray(event.actor, [...who.keys()]), inArray(event.type, Object.keys(WORDS))))
    .orderBy(desc(event.at))
    .limit(limit);
  return {
    changes: rows.map((r) => ({
      id: r.id,
      at: r.at.toISOString(),
      who: who.get(r.actor)!,
      what: WORDS[r.type]!,
      on: `${THING[r.entity] ?? r.entity.replace(/_/g, ' ')} ${r.entityId.slice(0, 8)}`,
    })),
  };
}
