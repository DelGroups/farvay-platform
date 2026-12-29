import { adminApi } from '@/server/admin/http';
import { moneyMoves } from '@/server/admin/money';
import { json } from '@/server/http';

export const dynamic = 'force-dynamic';

// Card payments and refunds of the last 30 days, for the Payments page. Owners and the money team only; read only.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'money'] }, async ({ db }) => json(await moneyMoves(db)));
}
