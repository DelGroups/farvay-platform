import { adminApi } from '@/server/admin/http';
import { body, json } from '@/server/http';
import { decideReport, ReportDecision, reportQueue } from '@/server/community/moderation';

// Reported posts, stories, comments and profiles (owners and support). Who reported is not shown.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db }) => json({ reports: await reportQueue(db) }));
}

// Keep it, or take it down. Recorded with the person's name.
export function POST(request: Request) {
  return adminApi(request, { roles: ['owner', 'support'] }, async ({ db, staff }) => json(await decideReport(db, staff, await body(request, ReportDecision))));
}
