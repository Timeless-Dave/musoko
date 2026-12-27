import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { env } from '@/config/env';

/**
 * Keeps a signed-in person's Supabase session fresh on each page request, as
 * the Supabase Next.js guide sets out. It only refreshes: no page is guarded
 * here (the account, dashboard and admin areas check the session themselves).
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  if (!env.supabaseConfigured) return response;
  // Visitors who never signed in carry no auth cookie; nothing to refresh.
  if (!request.cookies.getAll().some((c) => c.name.startsWith('sb-'))) return response;

  const supabase = createServerClient(env.supabaseUrl!, env.supabasePublishableKey!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Nothing between createServerClient and getClaims: this call refreshes the token.
  await supabase.auth.getClaims();
  return response;
}
