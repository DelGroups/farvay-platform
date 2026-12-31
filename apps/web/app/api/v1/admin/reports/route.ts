import { reports } from '@/server/admin/reports';
import { adminApi } from '@/server/admin/http';
import { json } from '@/server/http';

// The last 30 days in numbers (owners and the money team): bookings and money by service, and partners. No names of travellers.
export function GET(request: Request) {
  return adminApi(request, { roles: ['owner', 'money'] }, async ({ db }) => json(await reports(db)));
}
