import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';
import { carForTeam } from '@/server/partner/photos';

// One car's photos for the check (owners and support).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json(await carForTeam(db, id)));
}
