import type { SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/config/env';
import { GatewayError } from '../../ports/errors';

let client: Promise<SupabaseClient> | null = null;

/**
 * The browser client, with the publishable key only. Loaded on first use so
 * the library stays out of the demo's first load. Sessions live in cookies
 * (from @supabase/ssr), so the server proxy can refresh them.
 */
export function supabase(): Promise<SupabaseClient> {
  if (!env.supabaseConfigured) {
    return Promise.reject(new GatewayError('not_configured', 'Supabase is not configured.'));
  }
  client ??= import('@supabase/ssr').then(({ createBrowserClient }) =>
    createBrowserClient(env.supabaseUrl!, env.supabasePublishableKey!),
  );
  return client;
}

interface PgError {
  code?: string;
  message: string;
}

/** A failed query, as the screens expect it. Never passes database text to a person. */
export function fromPg(error: PgError, notFoundMessage = 'That was not found.'): GatewayError {
  if (error.code === '42501' || error.code === 'PGRST301') return new GatewayError('forbidden', 'You cannot do that.');
  if (error.code === 'P0002' || error.code === 'PGRST116') return new GatewayError('not_found', notFoundMessage);
  if (error.code === '22023' || error.code === '23514' || error.code === 'P0001') {
    // Functions raise the form's own field code as the message (e.g. "farm_exists").
    return new GatewayError('invalid', 'Check the form.', { fields: { form: error.message } });
  }
  return new GatewayError('not_configured', 'Musoko could not reach its database. Try again.');
}

/** Unwraps a query result or throws the screen-facing error. */
export function must<T>(result: { data: T | null; error: PgError | null }, notFoundMessage?: string): T {
  if (result.error) throw fromPg(result.error, notFoundMessage);
  if (result.data === null) throw new GatewayError('not_found', notFoundMessage ?? 'That was not found.');
  return result.data;
}
