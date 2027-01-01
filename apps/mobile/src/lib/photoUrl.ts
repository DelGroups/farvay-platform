/** Only the site's own offer-photo addresses get the traveller's token; anything else is skipped (review PR 101). */
export const okPhotoUrl = (u: string) => /^\/api\/v1\/transfers\/offers\/[\w-]+\/photos\/[\w-]+$/.test(u);
