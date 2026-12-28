import { approveApplication } from '@/server/admin/actions';
import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

// Let a company in. It gives the applicant's email access to the partner panel, so: owners only, with a fresh device check.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) => json(await approveApplication(db, staff, id)));
}
