import { expect, test } from '@playwright/test';

// Sign in with Google and Apple: the server sends the traveller to each one, with Ride2Room's return address.
test.skip(({ isMobile }) => isMobile, 'runs once');
test.skip(() => Boolean(process.env.BASE_URL), 'needs the test keys of the local test server');

for (const [provider, host] of [
  ['google', 'accounts.google.com'],
  ['apple', 'appleid.apple.com'],
] as const) {
  test(`sign in with ${provider} goes to ${host} and comes back to Ride2Room`, async ({ request, baseURL }) => {
    const r = await request.post('/api/auth/sign-in/social', { data: { provider, callbackURL: '/my-trips' } });
    expect(r.status()).toBe(200);
    const url = new URL((await r.json()).url);
    expect(url.host).toBe(host);
    expect(url.searchParams.get('redirect_uri')).toBe(`${baseURL}/api/auth/callback/${provider}`);
  });
}
