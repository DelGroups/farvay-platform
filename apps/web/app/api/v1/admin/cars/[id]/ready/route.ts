import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';
import { markReady } from '@/server/partner/photos';

// The car is checked and gets requests from now on. Owners and support, after a fresh device check; recorded.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'], fresh: 'sensitive' }, async ({ db, staff }) => json(await markReady(db, staff, id)));
}
