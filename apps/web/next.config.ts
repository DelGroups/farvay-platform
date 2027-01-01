import type { NextConfig } from 'next';

// Runs the same on Vercel and on our own server (Docker, `output: 'standalone'`).
// Do not add Vercel-only features here; see docs/adr/0003-hosting-vercel-first.md.
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), payment=(self), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

// Sample prices must not end up in search results before launch (see robots.txt route).
if (process.env.ALLOW_INDEXING !== '1') security.push({ key: 'X-Robots-Tag', value: 'noindex' });

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  outputFileTracingIncludes: { '/**': ['./designs/**', './content/**', './brand/**', './server/db/migrations/**', './public/assets/events/*.js'] },
  async headers() {
    return [
      { source: '/:path*', headers: security },
      {
        // Pictures and fonts of the approved designs. File names are not hashed yet, so keep it to a day.
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
    ];
  },
};

export default config;
