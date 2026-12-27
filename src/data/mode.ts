/**
 * Which data this browser is using. Opening /demo sets a cookie and the whole
 * site then runs on the in-browser sample data, with the same screens and
 * flows; /demo/leave clears it. With no Supabase configured the site also runs
 * on the sample data, without the demo bar, so a clean checkout still works.
 */
export const DEMO_COOKIE = 'musoko_demo';

export type DataSource =
  /** Supabase. */
  | 'live'
  /** The visitor chose the demo at /demo. The demo bar shows. */
  | 'demo'
  /** No Supabase configured: the sample data, for local development. */
  | 'local';

export function chooseDataSource(supabaseConfigured: boolean, cookieHeader: string | null): DataSource {
  if (cookieHeader && hasDemoCookie(cookieHeader)) return 'demo';
  return supabaseConfigured ? 'live' : 'local';
}

export function hasDemoCookie(cookieHeader: string): boolean {
  return cookieHeader.split(';').some((part) => part.trim() === `${DEMO_COOKIE}=1`);
}
