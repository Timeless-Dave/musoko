import { NextResponse, type NextRequest } from 'next/server';
import { isMissingPublicPage } from '@/data/adapters/supabase/page-exists';
import { updateSession } from '@/data/adapters/supabase/proxy-session';

export async function proxy(request: NextRequest) {
  // A farm or pickup place that is not listed answers 404, so search engines drop it.
  if (await isMissingPublicPage(request)) {
    return NextResponse.rewrite(new URL('/_not-found', request.url), { status: 404 });
  }
  return updateSession(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|demo|brand/|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)'],
};
