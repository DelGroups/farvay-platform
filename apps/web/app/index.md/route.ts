import { markdownResponse, readContent, toursAndPlannerMarkdown } from '@/lib/design';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readContent('home.md').trimEnd() + toursAndPlannerMarkdown());
}
