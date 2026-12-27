import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_COOKIE } from '@/data';

/** Only a same-site path, never another host. */
export function safeNext(raw: string | null): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/demo') ? raw : '/';
}

/**
 * Opens the demo: the whole site runs on the sample data in this browser, with
 * the same screens and flows as the live site. A full page load follows, so
 * every screen switches at once.
 */
export function GET(request: NextRequest): NextResponse {
  const to = safeNext(request.nextUrl.searchParams.get('to'));
  const response = NextResponse.redirect(new URL(to, request.url));
  response.cookies.set(DEMO_COOKIE, '1', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
  response.headers.set('cache-control', 'no-store');
  return response;
}
