import { action, bakuMap, facts, FROM, LAYERS, metres, minutes, steps } from '@/lib/baku-map';
import { BRAND } from '@/lib/brand';
import { markdownResponse } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// The Baku map as text (ADR 0029): every place, its facts, the main action and the walk there.
export function GET() {
  const m = bakuMap();
  const out = [
    '# Baku on one map',
    '',
    `Sights, food, metro and the things you need in central Baku, with the way between them. Page: ${SITE_URL}/baku/map`,
    '',
    `Each place has its own address: ${SITE_URL}/baku/map#place-<id>. Walks start at ${FROM.me}; for some places also at ${FROM.metro1}. The website shows the way and the steps; it never asks where you are. Hours and prices are samples, except where a place says "checked December 2026".`,
  ];
  for (const [g, name] of LAYERS) {
    out.push('', `## ${name}`);
    for (const p of m.places.filter((q) => q.g === g)) {
      const a = action(p);
      out.push('', `### ${p.n}`, '', `${p.sub}. Address: ${SITE_URL}/baku/map#place-${p.id}`);
      if (p.about) out.push('', p.about);
      const f = facts(p);
      if (f.length) out.push('', ...f.map(([k, v]) => `- ${k}: ${v}`));
      if (p.hours) out.push(`- ${p.real ? 'Checked December 2026' : 'Sample times and prices'}`);
      out.push('', `[${a.label}](${SITE_URL}${a.href})`);
      for (const from of ['me', 'metro1'] as const) {
        const r = m.routes[from === 'me' ? p.id : `metro1>${p.id}`];
        if (!r) continue;
        out.push('', `On foot from ${FROM[from]}: ${minutes(r.s)}, ${metres(r.m)}.`, '');
        steps(p, r, from).forEach((s, i) => out.push(`${i + 1}. ${s.text}${s.dist ? ` (${s.dist})` : ''}`));
      }
    }
  }
  out.push('', `Spoken turn-by-turn on the street comes with the ${BRAND} app.`, '', 'Map data © OpenStreetMap contributors (ODbL); walks by OSRM.', '');
  return markdownResponse(out.join('\n'));
}
