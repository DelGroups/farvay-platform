import { markdownResponse, readDesign } from '@/lib/design';

export const dynamic = 'force-static';

// Help in plain text, for people and AI agents.
export function GET() {
  return markdownResponse(readDesign('account', 'md'));
}
