import { NextResponse, type NextRequest } from 'next/server';
import { checkPublicPage } from '@/data/adapters/supabase/page-exists';
import { updateSession } from '@/data/adapters/supabase/proxy-session';

export async function proxy(request: NextRequest) {
  // A farm or pickup place that is not listed answers 404, so search engines drop it.
  // A public record replaced by the farm's own profile sends its old links there.
  const page = await checkPublicPage(request);
  if (page.kind === 'missing') return NextResponse.rewrite(new URL('/_not-found', request.url), { status: 404 });
  if (page.kind === 'moved') return NextResponse.redirect(new URL(page.to, request.url), 308);
  return updateSession(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/|demo|brand/|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)'],
};
