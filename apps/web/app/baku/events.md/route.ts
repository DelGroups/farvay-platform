import { markdownResponse, readDesign } from '@/lib/design';
import { eventMarkdownForToday } from '@/lib/event-page';

export const dynamic = 'force-dynamic';

export function GET() {
  return markdownResponse(eventMarkdownForToday(readDesign('events', 'md'), new Date()));
}
