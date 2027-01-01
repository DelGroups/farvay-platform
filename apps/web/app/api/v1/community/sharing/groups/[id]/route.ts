import { api, json } from '@/server/http';
import { authorView } from '@/server/community/api';
import { requireMember } from '@/server/community/people';
import { clockOf, groupOf, leaveGroup } from '@/server/community/sharing';
import { partyView } from '@/server/community/sharing-api';

// Your group: who is in it, the car that fits, your part of today's estimate, and the chat (?after=<message id> for newer).
export function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return api(request, async (ctx) => {
    const me = await requireMember(ctx.db, ctx.user as { id: string; anonymous?: boolean });
    const g = await groupOf(ctx.db, me, (await params).id, new URL(request.url).searchParams.get('after') ?? undefined);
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
      next: 'Chista sends one car request for the group once booking opens; the one who opened the trip picks the offer and each pays their own seats.',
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
