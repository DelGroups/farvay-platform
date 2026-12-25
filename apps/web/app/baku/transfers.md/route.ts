import { markdownResponse, readDesign } from '@/lib/design';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readDesign('transfers', 'md'));
}
