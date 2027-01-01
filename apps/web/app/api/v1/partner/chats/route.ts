import { partnerChats } from '@/server/chat';
import { api, json } from '@/server/http';
import { partnerOf } from '@/server/partner/service';

// The panel's chat list: the company's bookings with messages (a driver's own sign-in: only their rides).
export async function GET(request: Request) {
  return api(request, async (ctx) => json({ chats: await partnerChats(ctx.db, await partnerOf(ctx.db, ctx.user)) }));
}
