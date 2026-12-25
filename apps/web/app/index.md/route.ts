import { markdownResponse, readContent } from '@/lib/design';

export const dynamic = 'force-static';

export function GET() {
  return markdownResponse(readContent('home.md'));
}
