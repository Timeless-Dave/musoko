import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { env } from '@/config/env';
import type { AccountStatus, FarmerProfileId, UserId, UserRole } from '@/domain/types';
import type { Actor } from '../../../ports/auth';
import { GatewayError } from '../../../ports/errors';

/**
 * The server's client, with the secret key. It bypasses row-level security,
 * so it only ever runs the app's own rules on behalf of a person the server
 * has verified. Never imported by client code ('server-only' enforces it).
 */
export function serviceClient(): SupabaseClient {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!env.supabaseConfigured || !secret) {
    throw new GatewayError('not_configured', 'The server is not connected to Supabase yet (SUPABASE_SECRET_KEY).');
  }
  return createClient(env.supabaseUrl!, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}

const ROLE_RANK: Record<UserRole, number> = { administrator: 0, farmer: 1, buyer: 2 };

/**
 * Who is calling, from the session cookie, checked with the Auth server. The
 * browser's own idea of its role is never used: the role, the farm and the
 * account status come from the database.
 */
export async function verifiedActor(service: SupabaseClient): Promise<Actor & { status: AccountStatus }> {
  const store = await cookies();
  const auth = createServerClient(env.supabaseUrl!, env.supabasePublishableKey!, {
    cookies: { getAll: () => store.getAll(), setAll: () => undefined },
  });
  const { data, error } = await auth.auth.getUser();
  if (error || !data.user) throw new GatewayError('forbidden', 'Sign in again.');
  const userId = data.user.id as UserId;

  const [roles, account, farm] = await Promise.all([
    service.from('user_roles').select('role').eq('user_id', userId),
    service.from('account_profiles').select('status').eq('user_id', userId).maybeSingle(),
    service.from('farmer_profiles').select('id').eq('user_id', userId).limit(1).maybeSingle(),
  ]);
  if (roles.error || account.error || farm.error) throw new GatewayError('not_configured', 'Musoko could not load your account. Try again.');
  const role = (roles.data ?? []).map((r) => r.role as UserRole).sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b])[0];
  if (!role) throw new GatewayError('forbidden', 'This account has no role.');
  const status = ((account.data?.status as AccountStatus | undefined) ?? 'active');
  if (status !== 'active') throw new GatewayError('forbidden', 'This account cannot do that.');
  return { userId, role, farmerProfileId: (farm.data?.id as FarmerProfileId | undefined) ?? null, status };
}
