import { markdownResponse, readDesign } from '@/lib/design';
import { RENT_SOON } from '@/lib/rent-soon';

export const dynamic = 'force-static';

// Agents read this twin first: it opens with the same "not open yet" note as the page and stays out of search.
export function GET() {
  const md = readDesign('rent', 'md');
  const title = md.indexOf('\n');
  if (!md.startsWith('# ') || title === -1) throw new Error('Rent text twin has no title line');
  const res = markdownResponse(`${md.slice(0, title)}\n\n> **Not open yet.** ${RENT_SOON}\n${md.slice(title)}`);
  res.headers.set('X-Robots-Tag', 'noindex');
  return res;
}
