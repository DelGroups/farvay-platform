// Short address for the privacy page (the account page's privacy step).
export function GET(request: Request) {
  return Response.redirect(new URL('/account#privacy', request.url), 308);
}
