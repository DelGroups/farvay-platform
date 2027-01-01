import { z } from 'zod';
import { json, readApi } from '@/server/community/api';
import { lookAround } from '@/server/community/sharing';

// Who else goes that way that day (a count, no names) and today's estimate for your seats. No sign-in; nothing is sent.
export function GET(request: Request) {
  return readApi(request, async ({ db }) => {
    const q = z
      .object({ from: z.string().max(20), to: z.string().max(20), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), people: z.coerce.number().int().min(1).max(7).default(1), city: z.string().max(40).optional() })
      .parse(Object.fromEntries(new URL(request.url).searchParams));
    return json(await lookAround(db, q));
  });
}
