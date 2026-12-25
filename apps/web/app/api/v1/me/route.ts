import { getAuth } from '@/server/auth';
import { api, body, json } from '@/server/http';
import { deleteAccount, profile, ProfileInput, updateProfile } from '@/server/me';

// The signed-in traveller's own account. Nobody can read or change another person's account: there is no id in the address.
export function GET(request: Request) {
  return api(request, async (ctx) => json({ me: await profile(ctx.db, ctx.user.id) }));
}

export function PATCH(request: Request) {
  return api(request, async (ctx) => json({ me: await updateProfile(ctx.db, ctx.user.id, await body(request, ProfileInput)) }));
}

/** Deletes the account: signed out everywhere; signing in within 30 days brings it back. */
export function DELETE(request: Request) {
  return api(request, async (ctx) => {
    // Sign this device out first, so the browser drops its session cookie too.
    const auth = await getAuth();
    const { headers } = await auth.api.signOut({ headers: request.headers, returnHeaders: true });
    const res = json(await deleteAccount(ctx.db, ctx.user.id));
    for (const c of headers.getSetCookie()) res.headers.append('Set-Cookie', c);
    return res;
  });
}
