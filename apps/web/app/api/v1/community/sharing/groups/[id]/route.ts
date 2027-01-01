import { api, json } from '@/server/http';
import { authorView } from '@/server/community/api';
import { requireMember } from '@/server/community/people';
import { clockOf, groupOf, leaveGroup } from '@/server/community/sharing';
import { partyView } from '@/server/community/sharing-api';
import { checkDeadline, groupBooking, groupOffers, openerOf, seatsOf } from '@/server/community/sharing-book';

// Your group: who is in it, the car that fits, your part of today's estimate, and the chat (?after=<message id> for newer).
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const gid = (await params).id;
    await groupOf(ctx.db, me, gid); // members only: 404 for anyone else before anything else runs
    await checkDeadline(ctx.db, gid).catch(() => null);
    const g = await groupOf(ctx.db, me, gid, new URL(request.url).searchParams.get('after') ?? undefined);
    const offers = g.group.status === 'asking' ? await groupOffers(ctx.db, me, gid) : [];
    const seats = await seatsOf(ctx.db, gid);
    const b = await groupBooking(ctx.db, gid);
    return json({
      id: g.group.id,
      from: g.group.fromPlace,
      to: g.group.toPlace,
      day: g.group.day,
      travellers: g.members.map(partyView),
      people: g.people,
      bags: g.bags,
      car: g.car,
      leaveAt: clockOf(g.leave.from),
      estimate: g.est && { currency: 'AZN', yourPart: g.est.part, car: g.est.car, alone: g.est.alone },
      status: g.group.status,
      opener: openerOf(g.members).intent.userId === me.userId,
      offers: offers.map((o) => ({ id: o.offer.id, company: o.provider.name, car: o.offer.carModel, year: o.offer.carYear, totalMinor: o.offer.totalMinor, yourPartMinor: o.yourPartMinor, currency: o.offer.currency, expiresAt: o.offer.expiresAt.toISOString() })),
      parts: seats.map((s) => ({ mine: s.userId === me.userId, seats: s.seats, amountMinor: s.amountMinor, status: s.status })),
      payBy: g.group.payBy?.toISOString() ?? null,
      booking: b ? { ref: b.ref, status: b.status } : null,
      next:
        g.group.status === 'open'
          ? 'The one who opened the trip asks our drivers (POST …/drivers).'
          : g.group.status === 'asking'
            ? 'The opener picks an offer (POST …/pick); after 12 hours anyone in the group may.'
            : g.group.status === 'picked'
              ? 'Each pays their own part (POST …/pay) before payBy; whoever does not leaves the group and the others pick again.'
              : g.group.status === 'booking'
                ? 'Everyone paid; the car is being booked.'
                : 'Booked. Leaving now gives nothing back (a refund when another traveller takes the seat is not built yet); the others never pay more.',
      messages: g.messages.map((m) => ({ id: m.id, by: authorView(g.names.get(m.authorId)!), mine: m.authorId === me.userId, text: m.text, createdAt: m.createdAt.toISOString() })),
    });
  });
}

// Leave the group. Free until the car is booked.
export function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    return json(await leaveGroup(ctx.db, me, (await params).id));
  });
}
