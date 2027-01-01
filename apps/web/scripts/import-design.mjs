#!/usr/bin/env node
// Brings an approved page design into the site without changing how it looks or behaves.
//
// The designs are built as single HTML files (one per service) in the project's design folders.
// This script copies one of them into `designs/<name>.html`, copies its pictures to
// `public/assets/<name>/`, and rewrites only what has to change on a real site:
//   - links between design previews become site addresses (/, /baku/transfers, /baku/hotels)
//   - relative picture and font paths become absolute paths under /assets
//   - preview-only tags are removed
//
// Usage: node scripts/import-design.mjs <home|baku|transfers|hotels|tickets|account|partner|admin|planner|tours|events|community|rent> <path to the design's dist folder>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Design previews link to each other by their preview address. On the site they are normal pages.
const PREVIEW_TO_ROUTE = {
  SUn5rozSCPsdef2phYy4nv: '/', // Home (W02), approved
  '4xtjKw8BQvq6Y164wZxcAw': '/baku/transfers', // Transfer path (W09-W26), approved
  AR4NuBbFrdcqNQUPHxzHKW: '/baku/hotels', // Hotels, approved
  TsibGRQDseS1ASiRvsVsh1: '/baku', // Baku city page (W06), approved
  YEcmfcJcohtUQLRPcKRHPx: '/baku/tickets', // Tickets (W11), approved
  SemzPV3VRtx8bQ7iGLLveN: '/account',
  J7qfXFSoFAouunctbKZf66: '/partner', // Partner panel, approved (numbers and rules come from the server)
  QSwFXiRWeq8AxnL5aQtjCX: '/plan',
  '2H5JJBAqb7s1BKRtmabKnC': '/baku/tours', // Tours from Baku (W13), approved by Del 2027-01-01 Baku time // Trip planner (W35/W36), agreed by Del 2026-12-31 with three fixes, done
  Fx39XNQH15mL8Fur311yVW: '/baku/events', // Event tickets (concerts, theatre, children), approved by Del 2027-01-01
  '3VapWWLU7tkQzjFya91Qud': '/admin', // Admin panel, approved (numbers and rules come from the server) // Sign in, account, help, partners, legal (W30), approved
  NCcmDCGFLEUrdSVDpZMuqt: '/community', // Community and trip sharing v2, approved by Del 2027-01-01
  DQPqSfXKAk2qnUwxsnWKxE: '/plan', // An older trip planner preview, linked from the community design
};

const PAGES = {
  home: {
    route: '/',
    markdown: null,
    title: 'Ride2Room | Transfers, hotels and tickets in Baku',
  },
  baku: { route: '/baku', markdown: 'baku.md' },
  transfers: { route: '/baku/transfers', markdown: 'transfers.md' },
  hotels: { route: '/baku/hotels', markdown: 'hotels.md' },
  tickets: { route: '/baku/tickets', markdown: 'tickets.md' },
  account: { route: '/account', markdown: 'help.md' },
  partner: { route: '/partner', markdown: null },
  admin: { route: '/admin', markdown: null },
  planner: { route: '/plan', markdown: 'planner.md' },
  tours: { route: '/baku/tours', markdown: 'tours.md' },
  events: { route: '/baku/events', markdown: 'events.md' },
  community: { route: '/community', markdown: null, title: 'Community | Ride2Room' },
  rent: { route: '/baku/rent', markdown: 'rent.md' }, // Car rental, approved by Del 2027-01-01
};

const FONTS = ['onest.woff2', 'onest-ext.woff2'];

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const [name, distArg] = process.argv.slice(2);
const page = PAGES[name];
if (!page || !distArg) fail('Usage: node scripts/import-design.mjs <home|baku|transfers|hotels|tickets|account|partner|admin|planner|tours|events|community|rent> <dist folder>');
const dist = path.resolve(distArg);
if (!fs.existsSync(path.join(dist, 'index.html'))) fail(`No index.html in ${dist}`);

let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const assetBase = `/assets/${name}`;

// 1. Preview links -> site addresses. A link that opened another preview in a new tab now opens in place.
const previewUrl = /https:\/\/claude\.ai\/artifact\/([A-Za-z0-9]+)/g;
html = html.replace(
  /href="https:\/\/claude\.ai\/artifact\/([A-Za-z0-9]+)([^"]*)"((?:\s+(?:target="_blank"|rel="noopener(?: noreferrer)?"))*)/g,
  (m, id, rest) => {
    const route = PREVIEW_TO_ROUTE[id];
    if (!route) fail(`Unknown preview link ${id}`);
    // A route that already carries a step (/#baku) keeps it; otherwise the link's own step is kept.
    return `href="${route.includes('#') && rest.startsWith('#') ? route : route + rest}"`;
  },
);
html = html.replace(previewUrl, (m, id) => {
  const route = PREVIEW_TO_ROUTE[id];
  if (!route) fail(`Unknown preview link ${id}`);
  return route;
});
// Scripts that opened the next preview in a new tab.
html = html.replaceAll("a.target='_blank';a.rel='noopener';", '');

// 2. Asset paths. Folders (p/, baku/) and top-level files of the design become absolute.
const entries = fs.readdirSync(dist, { withFileTypes: true });
const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
const files = entries
  .filter((e) => e.isFile() && e.name !== 'index.html' && !e.name.endsWith('.md') && !FONTS.includes(e.name) && !/^rules\.sample/.test(e.name))
  .map((e) => e.name);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const before = '(?<=["\'(`,=\\s])';
for (const d of dirs) html = html.replace(new RegExp(before + esc(d) + '/', 'g'), `${assetBase}/${d}/`);
for (const f of files)
  html = html.replace(new RegExp(before + esc(f) + '(?=["\'`)\\s,])', 'g'), `${assetBase}/${f}`);
for (const f of FONTS) html = html.replace(new RegExp(before + esc(f) + '(?=["\'`)\\s,])', 'g'), `/assets/fonts/${f}`);

// 3. Preview-only tags and the plain-text twin's address.
html = html.replace(/<meta name="claude:search"[^>]*>\n?/, '');
// Sample business values for the design preview only (rules.sample.js): never on the site, never in this repository.
html = html.replace(/<script[^>]*\sdata-preview[^>]*>\s*<\/script>\n?/g, '');
if (/rules\.sample/.test(html)) fail('A preview-only rules file is still referenced');
if (page.markdown) html = html.replace(`href="${page.markdown}"`, `href="${page.route}.md"`);
if (page.title) html = html.replace(/<title>[^<]*<\/title>/, `<title>${page.title}</title>`);

// Anything relative that is left would break on a sub-path: stop here instead of shipping it.
const leftover = [...html.matchAll(/(?:src|href|data-src|data-srcset|srcset)="(?!\/|#|https?:|mailto:|tel:|data:|\$\{)([^"]+)"/g)].map(
  (m) => m[1],
);
if (leftover.length) fail(`Relative paths left: ${[...new Set(leftover)].join(', ')}`);

// 4. Write the page and its files.
fs.mkdirSync(path.join(root, 'designs'), { recursive: true });
fs.writeFileSync(path.join(root, 'designs', `${name}.html`), html);
if (page.markdown) {
  let md = fs.readFileSync(path.join(dist, page.markdown), 'utf8');
  md = md.replace(previewUrl, (m, id) => PREVIEW_TO_ROUTE[id] ?? m);
  fs.writeFileSync(path.join(root, 'designs', `${name}.md`), md);
}
const out = path.join(root, 'public', 'assets', name);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of files) {
  // A design split into separate script and style files (events) names its pictures and fonts relative to the page:
  // the same rewrite as the HTML, so they load from /assets on the site too.
  if (!/\.(js|css)$/.test(f)) {
    fs.copyFileSync(path.join(dist, f), path.join(out, f));
    continue;
  }
  let text = fs.readFileSync(path.join(dist, f), 'utf8');
  for (const d of dirs) text = text.replace(new RegExp(before + esc(d) + '/', 'g'), `${assetBase}/${d}/`);
  for (const ft of FONTS) text = text.replace(new RegExp(before + esc(ft) + '(?=["\'`)\\s,])', 'g'), `/assets/fonts/${ft}`);
  fs.writeFileSync(path.join(out, f), text);
}
for (const d of dirs) fs.cpSync(path.join(dist, d), path.join(out, d), { recursive: true });
const fonts = path.join(root, 'public', 'assets', 'fonts');
fs.mkdirSync(fonts, { recursive: true });
for (const f of FONTS) if (fs.existsSync(path.join(dist, f))) fs.copyFileSync(path.join(dist, f), path.join(fonts, f));

console.log(`${name}: ${(html.length / 1024).toFixed(0)} KB HTML, ${files.length} files and ${dirs.length} folders copied`);
