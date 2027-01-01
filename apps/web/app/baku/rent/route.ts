import { htmlResponse, readDesign, withHead } from '@/lib/design';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-static';

// Until the rental API is connected, the page runs on its own sample companies and nothing is booked: it says so on the
// first page, beside the offers and at the payment step. The notes go when the live script arrives (issue 119).
const NOTE = 'Car rental opens soon. The companies, cars and prices here are samples, and nothing is booked or charged yet.';
const note = (cls = '') => `<p class="wholeR soonR${cls}" role="note">${NOTE}</p>`;

function put(html: string, anchor: string, withNote: string): string {
  if (!html.includes(anchor)) throw new Error(`Rent design has no ${anchor}`);
  return html.replace(anchor, withNote);
}

// The approved car rental pages as they are (ADR 0004). The design's own list of pages for review is not part of the site.
export function GET() {
  let html = readDesign('rent');
  html = put(html, '<div class="page one infoR">', `<div class="page one infoR">${note(' firstR')}`);
  html = put(html, '<p class="wholeR">', `${note()}<p class="wholeR">`);
  html = put(html, '<div class="page one bankR">', `<div class="page one bankR">${note(' firstR')}`);
  return htmlResponse(
    withHead(
      html,
      `<link rel="canonical" href="${SITE_URL}/baku/rent"><meta name="robots" content="noindex"><style>.pagesR{display:none!important}.soonR{margin:0 0 12px;background:var(--gold-soft);color:var(--ink)}.soonR.firstR{margin:0 0 28px}</style>`,
    ),
  );
}
