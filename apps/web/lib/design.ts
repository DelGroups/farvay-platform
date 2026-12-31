import fs from 'node:fs';
import path from 'node:path';
import { withBrand } from './brand';
import { withOwnAddress } from './site';

/**
 * Approved page designs, imported as they are by scripts/import-design.mjs.
 * They are served as finished HTML so the approved look, speed and behaviour stay exactly the same.
 * They become React components screen by screen when the backend connects to them.
 */
export type DesignName = 'home' | 'baku' | 'transfers' | 'hotels' | 'tickets' | 'account' | 'partner' | 'admin';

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
