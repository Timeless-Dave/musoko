import type { NextRequest } from 'next/server';
import { env } from '@/config/env';
import { hasDemoCookie } from '@/data/mode';

/**
 * Lets the proxy answer a missing farm or pickup place with a real 404.
 *
 * With Cache Components the page shell is sent, with a 200, before the page
 * can look anything up, so the check has to run here, before rendering. It
 * asks only whether a slug exists in the public views, the same ones the
 * pages read, so a draft or unpublished farm is missing here too.
 *
 * It fails open: if Supabase is slow or answers with an error, the page
 * renders as before and shows its own "not listed" message.
 */

/** The public views that hold each kind of page, in the order to ask them. */
export function viewsForPath(pathname: string): { slug: string; views: string[] } | null {
  const parts = pathname.split('/').filter(Boolean);
  let slug: string | undefined;
  let views: string[] = [];
  if (parts.length === 3 && parts[0] === 'farmers' && parts[1] === 'public') {
    slug = parts[2];
    views = ['public_directory_farms'];
  } else if (parts.length === 2 && parts[0] === 'farmers' && parts[1] !== 'public') {
    slug = parts[1];
    views = ['public_farms'];
  } else if (parts.length === 2 && parts[0] === 'pickup') {
    slug = parts[1];
    views = ['public_pickup_locations', 'public_markets'];
  }
  if (!slug) return null;
  try {
    return { slug: decodeURIComponent(slug), views };
  } catch {
    return null;
  }
}

/** A full page load, not a client-side navigation, prefetch or server action. */
function isDocumentRequest(request: NextRequest): boolean {
  if (request.method !== 'GET') return false;
  const h = request.headers;
  return !h.has('rsc') && !h.has('next-router-prefetch') && !h.has('next-action');
}

const TIMEOUT_MS = 1500;

/** True only when every view answered and none holds the slug. */
export async function isMissingPublicPage(request: NextRequest): Promise<boolean> {
  if (!env.supabaseConfigured || !isDocumentRequest(request)) return false;
  if (hasDemoCookie(request.headers.get('cookie') ?? '')) return false;
  const target = viewsForPath(request.nextUrl.pathname);
  if (!target) return false;

  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const answers = await Promise.all(
      target.views.map(async (view) => {
        const url = `${env.supabaseUrl}/rest/v1/${view}?select=slug&slug=eq.${encodeURIComponent(target.slug)}&limit=1`;
        const res = await fetch(url, { headers: { apikey: env.supabasePublishableKey! }, signal, cache: 'no-store' });
        if (!res.ok) return null;
        const rows: unknown = await res.json();
        return Array.isArray(rows) ? rows.length > 0 : null;
      }),
    );
    return answers.every((found) => found === false);
  } catch {
    return false;
  }
}
