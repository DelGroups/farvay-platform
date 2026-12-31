import fs from 'node:fs';
import path from 'node:path';
import { withBrand } from './brand';
import { withOwnAddress } from './site';

/**
 * Approved page designs, imported as they are by scripts/import-design.mjs.
 * They are served as finished HTML so the approved look, speed and behaviour stay exactly the same.
 * They become React components screen by screen when the backend connects to them.
 */
export type DesignName = 'home' | 'baku' | 'transfers' | 'hotels' | 'tickets' | 'account' | 'partner' | 'admin' | 'planner' | 'tours';

const dir = path.join(process.cwd(), 'designs');

export function readDesign(name: DesignName, ext: 'html' | 'md' = 'html'): string {
  return withBrand(withOwnAddress(fs.readFileSync(path.join(dir, `${name}.${ext}`), 'utf8')));
}

export function readContent(file: string): string {
  return fs.readFileSync(path.join(process.cwd(), 'content', file), 'utf8');
}

export function htmlResponse(body: string): Response {
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export function markdownResponse(body: string): Response {
  return new Response(body, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept' },
  });
}

/** Adds tags to the end of <head>: the canonical address and, where a design has none, structured data. */
export function withHead(html: string, tags: string): string {
  const at = html.indexOf('</head>');
  if (at === -1) throw new Error('Design has no </head>');
  return html.slice(0, at) + tags + html.slice(at);
}

/**
 * Phones keep the moving city light: the scroll depth, pointer depth and lamp flicker each made the seven
 * 1920 px wide scene layers into separate GPU surfaces (about 1 GB at 3x), and iPhone Safari closed the page while
 * scrolling. On small or touch screens the layers stay flat; the plane, the light of the hour and the booking box still move; the flickering night lights stay off, as with reduced motion.
 */
export const LIGHT_SCENE_ON_PHONES =
  '<style>@media (max-width:759px),(pointer:coarse){#scene>.pl{animation:none!important;will-change:auto!important;transform:none!important}#scene .lamp.show{animation:none!important}#plane{will-change:auto!important}}</style>';
