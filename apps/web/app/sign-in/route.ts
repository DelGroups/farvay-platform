// Short address for the account page's sign-in step.
export function GET(request: Request) {
  return Response.redirect(new URL('/account#sign-in', request.url), 308);
}
