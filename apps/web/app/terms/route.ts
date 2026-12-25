// Short address for the terms page (the account page's terms step).
export function GET(request: Request) {
  return Response.redirect(new URL('/account#terms', request.url), 308);
}
