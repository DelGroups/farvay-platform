import { adminApi } from '@/server/admin/http';
import { changeRole, removeMember, RoleInput } from '@/server/admin/staff';
import { body, json } from '@/server/http';

type P = { params: Promise<{ id: string }> };

// Change a role or take someone off the team. Owners only, with a fresh device check; the last owner stays.
export async function PATCH(request: Request, { params }: P) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) =>
    json({ member: await changeRole(db, staff, id, (await body(request, RoleInput)).role) }),
  );
}

export async function DELETE(request: Request, { params }: P) {
  const { id } = await params;
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) => json(await removeMember(db, staff, id)));
}
