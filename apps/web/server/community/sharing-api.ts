import { authorView } from './api';
import type { Profile } from './people';
import { clockOf, FROM, TO, type Intent, type Match } from './sharing';

/** What another traveller may see of a sharing: first name, road, day, people, bags, area, window. Never more. */
export function intentView(i: Intent) {
  return {
    id: i.id,
    what: i.what,
    from: { id: i.fromPlace, name: FROM[i.fromPlace] ?? i.fromPlace },
    to: { id: i.toPlace, name: TO[i.toPlace] ?? i.toPlace },
    day: i.day,
    flexible: i.flexible,
    people: i.people,
    bags: i.bags,
    area: i.area,
    leave: { from: clockOf(i.leaveFrom), to: clockOf(i.leaveTo) },
    language: i.language,
  };
}

export function partyView(x: { intent: Intent; profile: Profile }) {
  return { person: authorView(x.profile), ...intentView(x.intent), language: undefined };
}

export function matchView(m: Match) {
  return {
    target: m.target.id,
    travellers: m.party.map(partyView),
    people: m.people,
    bags: m.bags,
    car: m.car,
    leaveAt: clockOf(m.leave),
    estimate: { currency: 'AZN', alone: m.est.alone, together: m.est.part, car: m.est.car, keep: m.est.keep, km: m.est.km, minutes: m.est.minutes, note: 'Today’s prices. The real price comes from the drivers’ offers after you all agree.' },
  };
}
