import { currentUser } from '@/server/auth';
import { getDb } from '@/server/db';
import { body, json, publicApi } from '@/server/http';
import { ApplicationInput, applyAsPartner } from '@/server/partner/service';

// "Partner with us": a company asks to join. No sign-in needed to send it; the email is confirmed by signing in with it.
export function POST(request: Request) {
  return publicApi(async () =>
    json(await applyAsPartner(await getDb(), await body(request, ApplicationInput), await currentUser(request)), 201),
  );
}
