import { adminApi } from '@/server/admin/http';
import { body, json } from '@/server/http';
import { MessageInput, teamReply } from '@/server/support/service';

// A person on the team answers a case (owners and support). The traveller sees "Ride2Room support", not the name.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await teamReply(db, staff.member.id, id, await body(request, MessageInput))));
}
