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
 *
 * A public-record page whose farm now has its own profile is not missing: it
 * moved, and the answer is a permanent redirect to the profile.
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

export type PageCheck = { kind: 'render' } | { kind: 'missing' } | { kind: 'moved'; to: string };

const RENDER: PageCheck = { kind: 'render' };

/** The slugs a view holds for one column value: an empty list when none, null when the answer could not be read. */
async function slugsWhere(view: string, column: string, value: string, signal: AbortSignal): Promise<string[] | null> {
  const url = `${env.supabaseUrl}/rest/v1/${view}?select=slug&${column}=eq.${encodeURIComponent(value)}&limit=1`;
  const res = await fetch(url, { headers: { apikey: env.supabasePublishableKey! }, signal, cache: 'no-store' });
  if (!res.ok) return null;
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) return null;
  return rows.map((r) => String((r as { slug?: unknown }).slug ?? ''));
}

/** Missing only when every view answered and none holds the slug. */
export async function checkPublicPage(request: NextRequest): Promise<PageCheck> {
  if (!env.supabaseConfigured || !isDocumentRequest(request)) return RENDER;
  if (hasDemoCookie(request.headers.get('cookie') ?? '')) return RENDER;
  const target = viewsForPath(request.nextUrl.pathname);
  if (!target) return RENDER;

  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const answers = await Promise.all(target.views.map((view) => slugsWhere(view, 'slug', target.slug, signal)));
    if (!answers.every((rows) => rows !== null && rows.length === 0)) return RENDER;
    if (target.views[0] === 'public_directory_farms') {
      const moved = await slugsWhere('public_farms', 'directory_slug', target.slug, signal);
      if (moved === null) return RENDER;
      if (moved[0]) return { kind: 'moved', to: `/farmers/${encodeURIComponent(moved[0])}` };
    }
    return { kind: 'missing' };
  } catch {
    return RENDER;
  }
}
