import { markdownResponse, readContent, toursAndPlannerMarkdown } from '@/lib/design';
import { cityOf } from '@/lib/destinations';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readContent('home.md').trimEnd() + toursAndPlannerMarkdown(cityOf()));
}
