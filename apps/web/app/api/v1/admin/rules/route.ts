import { adminApi } from '@/server/admin/http';
import { RulesInput, saveRules } from '@/server/admin/rules';
import { body, json } from '@/server/http';
import { rulesFor } from '@/server/partner/service';

export const dynamic = 'force-dynamic';

// Ride2Room's rules (only in the database). Every team member reads them; owners change them after a fresh device check.
export function GET(request: Request) {
  return adminApi(request, {}, async ({ db }) => json({ rules: await rulesFor(db) }));
}

export function PUT(request: Request) {
  return adminApi(request, { roles: ['owner'], fresh: 'sensitive' }, async ({ db, staff }) =>
    json(await saveRules(db, staff, (await body(request, RulesInput)).values)),
  );
}
