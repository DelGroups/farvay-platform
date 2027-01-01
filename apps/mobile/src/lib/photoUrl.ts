/** Only the site's own offer-photo addresses get the traveller's token; anything else is skipped (review PR 101). */
export const okPhotoUrl = (u: string) => /^\/api\/v1\/transfers\/offers\/[\w-]+\/photos\/[\w-]+$/.test(u);

/**
 * A Lobby picture address the app may load: a path on the site itself (made absolute with `base`), or an https address
 * on the site's own host. Anything else is dropped, so a strange value never makes the app load from elsewhere.
 */
export function lobbyPicUrl(u: string | null | undefined, base: string, siteHost: string): string | null {
  if (!u) return null;
  if (/^\/(?!\/)[\w\-/.]+(\?[\w=&-]*)?$/.test(u)) return base + u;
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.host === siteHost ? u : null;
  } catch {
    return null;
  }
}
