// Short address for the account page's help step.
export function GET(request: Request) {
  return Response.redirect(new URL('/account#help', request.url), 308);
}
