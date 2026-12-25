import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Agent-friendly SOP §1: allow AI search and AI agents; training is off until Del decides.
// Preview deployments (VERCEL_ENV=preview) ask search engines not to index them.
export function GET() {
  const preview = process.env.VERCEL_ENV === 'preview';
  const body = preview
    ? 'User-agent: *\nDisallow: /\n'
    : [
        '# Farvay: AI search and AI agents are welcome. See /llms.txt',
        'User-agent: *',
        'Content-Signal: search=yes, ai-input=yes, ai-train=no',
        'Allow: /',
        '',
        `Sitemap: ${SITE_URL}/sitemap.xml`,
        '',
      ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
