import fs from 'node:fs';
import path from 'node:path';

/**
 * The brand, set in one place (ADR 0013). The approved designs were drawn as "Farvay"; they are served with this name and
 * this logo instead, so a new name or logo never needs eight design rebuilds. The logo file is brand/logo.svg.
 */
export const BRAND = 'Ride2Room';

let logo: string | null = null;
/** The logo as inline SVG markup, without its comment, ready for a class, role and label. */
export function logoSvg(): string {
  if (logo === null) {
    const raw = fs.readFileSync(path.join(process.cwd(), 'brand', 'logo.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
    if (!/^<svg\b[^>]*\bviewBox=/.test(raw) || /<script|<foreignObject|<image|\son[a-z]+=|javascript:|(xlink:)?href="(?!#)/i.test(raw))
      throw new Error('brand/logo.svg must be one <svg> with a viewBox, no scripts, no embedded content and no outside links');
    logo = raw.replace(/\s(width|height|class|role|aria-label)="[^"]*"/g, '');
  }
  return logo;
}

/**
 * Serves a design under the brand: the drawn logo is swapped for brand/logo.svg (keeping the design's own class, so its
 * size stays), and the old name in words becomes the brand. Lower-case "farvay" is left alone: it is in storage keys,
 * ids and file names that must not change.
 */
export function withBrand(text: string): string {
  const svg = logoSvg();
  let out = text.replace(/<svg class="(logo[^"]*)"[^>]*>[\s\S]*?<\/svg>/g, (_m, cls: string) => svg.replace('<svg', `<svg class="${cls}" role="img" aria-label="${BRAND}"`));
  out = out.replace(/\bFarvay\b/g, BRAND).replace(/\bFARVAY\b/g, BRAND.toUpperCase());
  return out;
}
