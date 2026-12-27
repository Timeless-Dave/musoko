/**
 * The one place the public environment is read. Client-safe: only NEXT_PUBLIC_*
 * values, each read by literal `process.env.NEXT_PUBLIC_X` access so Next can
 * inline it. Server secrets live in env.server.ts.
 *
 * There is no mode switch. Musoko runs on Supabase when both values are set,
 * and on the in-browser demo when they are not (a clean checkout still runs),
 * or when a visitor opens /demo.
 */
export interface Env {
  supabaseUrl: string | null;
  /** The publishable key (sb_publishable_…). Public by design; row-level security protects the data. */
  supabasePublishableKey: string | null;
  supabaseConfigured: boolean;
}

export function readEnv(raw: {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
}): Env {
  const url = (raw.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
  const key = (raw.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  if ((url === '') !== (key === '')) {
    throw new Error(
      url === ''
        ? 'NEXT_PUBLIC_SUPABASE_URL is missing while NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is set. Set both, or neither for the demo.'
        : 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing while NEXT_PUBLIC_SUPABASE_URL is set. Set both, or neither for the demo.',
    );
  }
  if (url !== '' && !/^https?:\/\//.test(url)) {
    throw new Error(`NEXT_PUBLIC_SUPABASE_URL must start with http:// or https://. Received "${url}".`);
  }
  return { supabaseUrl: url || null, supabasePublishableKey: key || null, supabaseConfigured: url !== '' };
}

export const env: Env = readEnv({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
