import { markdownResponse, readDesign } from '@/lib/design';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readDesign('tickets', 'md') + '\nConcerts, theatre and shows for children, with dates and seats: [/baku/events](/baku/events) ([plain text](/baku/events.md)).\n');
}
