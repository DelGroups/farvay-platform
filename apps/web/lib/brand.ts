import fs from 'node:fs';
import path from 'node:path';

/**
 * The brand, set in one place (ADR 0013). The approved designs were drawn as "Farvay"; they are served with this name and
 * this logo instead, so a new name or logo never needs eight design rebuilds. The logo file is brand/logo.svg.
 */
export const BRAND = 'Ride2Room';

/** The social part's name (Del, 2027-01-01: "Lobby"). Its address stays /community. */
export const SOCIAL = 'Lobby';

let logo: string | null = null;
/** The logo as inline SVG markup, without its comment, ready for a class, role and label. */
// Only plain drawing elements: the file is placed inline in every page.
const LOGO_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask']);

export function logoSvg(): string {
  if (logo === null) {
    const raw = fs.readFileSync(path.join(process.cwd(), 'brand', 'logo.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
    const tags = [...raw.matchAll(/<\/?\s*([a-zA-Z][\w:-]*)/g)].map((m) => m[1] ?? '');
    const bad = tags.find((t) => !LOGO_TAGS.has(t));
    if (!/^<svg\b[^>]*\bviewBox=/.test(raw) || bad || /\son[a-z]+\s*=|javascript:|url\(|(xlink:)?href\s*=\s*["'](?!#)/i.test(raw))
      throw new Error(`brand/logo.svg must be one <svg> with a viewBox, simple shapes and text only, no scripts, styles or outside links${bad ? ` (found <${bad}>)` : ''}`);
    logo = raw.replace(/\s(width|height|class|role|aria-label)="[^"]*"/g, '');
  }
  return logo;
}

/**
 * Serves a design under the brand: the drawn logo is swapped for brand/logo.svg (keeping the design's own class, so its
 * size stays), and the old name in words becomes the brand. Lower-case "farvay" is left alone: it is in storage keys,
 * ids and file names that must not change.
 */
const ICONS = '<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">';

export function withBrand(text: string): string {
  const svg = logoSvg();
  let out = text.replace(/<svg class="(logo[^"]*)"[^>]*>[\s\S]*?<\/svg>/g, (_m, cls: string) => svg.replace('<svg', `<svg class="${cls}" role="img" aria-label="${BRAND}"`));
  out = out.replace(/\bFarvay\b/g, BRAND).replace(/\bFARVAY\b/g, BRAND.toUpperCase());
  // The designs use --lg only for the logo accent; on light backgrounds the Ride2Room accent is #DB7412.
  out = out.replace(/--lg:#A67B27/g, '--lg:#DB7412');
  if (out.includes('</head>') && !out.includes('rel="icon"'))
    out = out.replace('</head>', `${ICONS}</head>`);
  return out;
}
