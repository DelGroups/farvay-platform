import { NextResponse, type NextRequest } from 'next/server';
import { PAGES } from '@/lib/site';

// Agent-friendly SOP §1: a page asked for with `Accept: text/markdown` gets its plain-text twin.
export function proxy(request: NextRequest) {
  const accept = request.headers.get('accept') ?? '';
  if (!accept.includes('text/markdown')) return NextResponse.next();
  const page = PAGES.find((p) => p.path === request.nextUrl.pathname);
  if (!page) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = page.markdown;
  return NextResponse.rewrite(url);
}

export const config = { matcher: ['/', '/baku', '/baku/:path*', '/account', '/community'] };
