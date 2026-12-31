import { markdownResponse, readDesign, toursAndPlannerMarkdown } from '@/lib/design';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readDesign('baku', 'md').trimEnd() + toursAndPlannerMarkdown());
}
