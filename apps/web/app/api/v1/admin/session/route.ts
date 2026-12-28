import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

export const dynamic = 'force-dynamic';

// Is the admin session still open? A background check: it does not count as use, so an unused panel still closes (ADR 0010).
export function GET(request: Request) {
  return adminApi(request, { quiet: true }, async ({ staff }) => json({ open: true, lastSeenAt: staff.state.lastSeenAt }));
}
