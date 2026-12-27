import 'server-only';
import { env } from './env';

/**
 * Server-only checks. Never import this from client code. The secret key is
 * not used by anything yet (sign-in and public reads use the publishable key
 * and row-level security), so a missing one is a warning, not a failure.
 */
export function assertServerEnv(): void {
  if (!env.supabaseConfigured) return;
  if (!process.env.SUPABASE_SECRET_KEY) {
    console.warn('[musoko] SUPABASE_SECRET_KEY is not set. Server jobs that need it will not run.');
  }
}
