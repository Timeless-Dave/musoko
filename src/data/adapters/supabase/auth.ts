import type { SupabaseClient, User } from '@supabase/supabase-js';
import { normalizeEmail, signInRefusal, signInSchema, signUpSchema } from '@/domain/accounts';
import type { AccountStatus, AccountType, FarmerProfileId, UserId, UserRole } from '@/domain/types';
import type { AuthService, Session } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import { supabase } from './client';

const ROLE_RANK: Record<UserRole, number> = { administrator: 0, farmer: 1, buyer: 2 };

const invalid = (message: string, fields: Record<string, string>) => new GatewayError('invalid', message, { fields });

/**
 * The Musoko session for a Supabase user, read under row-level security: the
 * person's own user row, roles, account profile and farm id. Null when the
 * account is suspended or removed (the caller then signs the browser out).
 */
export async function sessionFor(db: SupabaseClient, user: User): Promise<Session | null> {
  const id = user.id;
  const [profile, roles, account, farm] = await Promise.all([
    db.from('users').select('display_name').eq('id', id).maybeSingle(),
    db.from('user_roles').select('role').eq('user_id', id),
    db.from('account_profiles').select('account_type, status, onboarded_at').eq('user_id', id).maybeSingle(),
    db.from('farmer_profiles').select('id').eq('user_id', id).limit(1).maybeSingle(),
  ]);
  const error = profile.error ?? roles.error ?? account.error ?? farm.error;
  if (error) throw new GatewayError('not_configured', 'Musoko could not load your account. Try again.');

  const role = (roles.data ?? [])
    .map((r) => r.role as UserRole)
    .sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b])[0];
  if (!role) return null;
  const status = (account.data?.status ?? 'active') as AccountStatus;
  if (status !== 'active') return null;

  return {
    user: {
      id: id as UserId,
      displayName: (profile.data?.display_name as string | undefined) ?? '',
      email: user.email ?? '',
    },
    role,
    farmerProfileId: role === 'farmer' ? ((farm.data?.id as FarmerProfileId | undefined) ?? null) : null,
    accountType: (account.data?.account_type as AccountType | null | undefined) ?? (role === 'administrator' ? 'administrator' : null),
    onboarded: account.data ? account.data.onboarded_at !== null : true,
  };
}

const keyOf = (s: Session | null) =>
  s ? `${s.user.id}:${s.role}:${s.farmerProfileId ?? ''}:${s.accountType ?? ''}:${s.onboarded}:${s.user.displayName}` : 'none';

/** Supabase Auth behind the same AuthService the local accounts use. */
export function createLiveAuth(): AuthService {
  const listeners = new Set<(session: Session | null) => void>();
  let last = 'unknown';

  const emit = (session: Session | null) => {
    const key = keyOf(session);
    if (key === last) return;
    last = key;
    for (const listener of listeners) listener(session);
  };

  /** A refused account is signed out here, so no screen keeps showing it. */
  async function current(db: SupabaseClient): Promise<Session | null> {
    // getUser asks the Auth server, so a stale or forged cookie is not trusted.
    const { data, error } = await db.auth.getUser();
    if (error || !data.user) return null;
    const session = await sessionFor(db, data.user);
    if (!session) await db.auth.signOut();
    return session;
  }

  let watching = false;
  async function watch() {
    if (watching) return;
    watching = true;
    const db = await supabase();
    db.auth.onAuthStateChange((event) => {
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      // Leave the Auth callback before querying, as Supabase recommends.
      setTimeout(() => void current(db).then(emit, () => emit(null)), 0);
    });
  }

  return {
    async getSession() {
      const db = await supabase();
      const session = await current(db);
      last = keyOf(session);
      return session;
    },

    async signIn(input) {
      const parsed = signInSchema.safeParse(input);
      if (!parsed.success) throw invalid('Check the email and password.', { password: 'credentials_wrong' });
      const db = await supabase();
      const { data, error } = await db.auth.signInWithPassword({
        email: normalizeEmail(parsed.data.email),
        password: parsed.data.password,
      });
      if (error || !data.user) {
        // One answer for an unknown email and a wrong password.
        if (error && error.status && error.status >= 500) throw new GatewayError('not_configured', 'Sign-in is not answering. Try again.');
        throw invalid('The email or password is not right.', { password: 'credentials_wrong' });
      }
      const account = await db.from('account_profiles').select('status').eq('user_id', data.user.id).maybeSingle();
      const refusal = signInRefusal(((account.data?.status as AccountStatus | undefined) ?? 'active'));
      if (refusal) {
        await db.auth.signOut();
        throw invalid('This account cannot sign in.', { email: refusal });
      }
      const session = await sessionFor(db, data.user);
      if (!session) {
        await db.auth.signOut();
        throw new GatewayError('forbidden', 'This account cannot sign in.');
      }
      emit(session);
      return session;
    },

    async signUp(input) {
      const parsed = signUpSchema.safeParse(input);
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
        throw invalid('The form is not complete.', fields);
      }
      const db = await supabase();
      const { data, error } = await db.auth.signUp({
        email: normalizeEmail(parsed.data.email),
        password: parsed.data.password,
        // Read only by the sign-up trigger to fill users.display_name. Never used to decide access.
        options: { data: { display_name: parsed.data.displayName.trim() } },
      });
      if (error) {
        if (error.code === 'user_already_exists' || error.code === 'email_exists') {
          throw invalid('That email already has an account.', { email: 'email_taken' });
        }
        if (error.code === 'weak_password') throw invalid('Use a longer password.', { password: 'password_too_short' });
        if (error.status === 429) throw invalid('Too many tries. Wait a minute.', { email: 'too_many_tries' });
        throw new GatewayError('not_configured', 'Sign-up is not answering. Try again.');
      }
      // With email confirmation on, Supabase answers an existing address with a
      // user that has no identities, and starts no session for a new one.
      if (data.user && data.user.identities?.length === 0) {
        throw invalid('That email already has an account.', { email: 'email_taken' });
      }
      if (!data.session || !data.user) throw invalid('Check your email to finish.', { email: 'check_email' });
      const session = await sessionFor(db, data.user);
      if (!session) throw new GatewayError('forbidden', 'The account could not be signed in.');
      emit(session);
      return session;
    },

    async signOut() {
      const db = await supabase();
      await db.auth.signOut();
      emit(null);
    },

    subscribe(listener) {
      listeners.add(listener);
      void watch();
      return () => listeners.delete(listener);
    },
  };
}

/** For other live modules: refresh every listener after a change that alters the session (onboarding). */
export type LiveAuth = ReturnType<typeof createLiveAuth>;
