import { api } from '@/server/http';
import { exportData } from '@/server/me';

// A copy of everything kept about the traveller, as a file they can save.
export function GET(request: Request) {
  return api(request, async (ctx) =>
    Response.json(await exportData(ctx.db, ctx.user.id), {
      headers: { 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="farvay-my-data.json"' },
    }),
  );
}
