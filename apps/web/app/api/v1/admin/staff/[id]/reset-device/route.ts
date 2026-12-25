import { adminApi } from '@/server/admin/http';
import { resetDevice } from '@/server/admin/staff';
import { json } from '@/server/http';

// A team member lost their device: an owner resets it, with a fresh device check of their own.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) => json(await resetDevice(db, staff, id)));
}
