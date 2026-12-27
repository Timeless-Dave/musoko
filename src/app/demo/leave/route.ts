import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_COOKIE } from '@/data';
import { safeNext } from '../route';

/** Back to the live site. The demo's sample data stays in this browser for next time. */
export function GET(request: NextRequest): NextResponse {
  const to = safeNext(request.nextUrl.searchParams.get('to'));
  const response = NextResponse.redirect(new URL(to, request.url));
  response.cookies.delete(DEMO_COOKIE);
  response.headers.set('cache-control', 'no-store');
  return response;
}
