import { newAccountProfile, normalizeEmail, signInRefusal, signInSchema, signUpSchema } from '@/domain/accounts';
import { asId, type Database, type InboxMessageId, type UserId, type UserRole } from '@/domain/types';
import { newId } from '@/lib/ids';
import type { AuthService, Session } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import { invalid } from './access';
import { hashPassword, newSalt, sameHash } from './password';
import type { DemoRuntime, DemoState } from './store';

const ROLE_RANK: Record<UserRole, number> = { administrator: 0, farmer: 1, buyer: 2 };

/** The strongest role on record for a user. */
export function roleOf(db: Database, userId: UserId): UserRole | null {
  const roles = db.user_roles.filter((r) => r.userId === userId).map((r) => r.role);
  if (roles.length === 0) return null;
  return roles.sort((a, b) => ROLE_RANK[a] - ROLE_RANK[b])[0]!;
}

/** The session for the signed-in account, or null when nobody is, or the account was suspended or removed. */
export function sessionFor(state: DemoState): Session | null {
  const userId = state.session.userId;
  if (!userId) return null;
  const { db } = state;
  const user = db.users.find((u) => u.id === userId);
  const role = roleOf(db, userId);
  if (!user || !role) return null;
  const account = db.account_profiles.find((a) => a.userId === userId);
  if (account && account.status !== 'active') return null;
  const farm = role === 'farmer' ? db.farmer_profiles.find((f) => f.userId === userId) : undefined;
  const email = db.user_credentials.find((c) => c.userId === userId)?.email ?? '';
  return {
    user: { id: user.id, displayName: user.displayName, email },
    role,
    farmerProfileId: farm?.id ?? null,
    accountType: account?.accountType ?? (role === 'administrator' ? 'administrator' : null),
    // An account with no profile row predates onboarding (an administrator, or a test's farmer).
    onboarded: account ? account.onboardedAt !== null : true,
  };
}

const keyOf = (s: Session | null) => (s ? `${s.user.id}:${s.role}:${s.farmerProfileId ?? ''}:${s.accountType ?? ''}:${s.onboarded}:${s.user.displayName}` : 'none');

export function createDemoAuth(runtime: DemoRuntime): AuthService {
  return {
    async getSession() {
      await runtime.ready();
      return sessionFor(runtime.read());
    },

    async signIn(input) {
      await runtime.ready();
      const parsed = signInSchema.safeParse(input);
      if (!parsed.success) throw invalid('Check the email and password.', { password: 'credentials_wrong' });
      const email = normalizeEmail(parsed.data.email);
      const { db } = runtime.read();
      const credential = db.user_credentials.find((c) => c.email === email);
      // Hash even when there is no such account, so the answer takes as long either way.
      const hash = await hashPassword(parsed.data.password, credential?.salt ?? 'no-such-account');
      if (!credential || !sameHash(hash, credential.passwordHash)) {
        throw invalid('The email or password is not right.', { password: 'credentials_wrong' });
      }
      const account = db.account_profiles.find((a) => a.userId === credential.userId);
      const refusal = account ? signInRefusal(account.status) : null;
      if (refusal) throw invalid('This account cannot sign in.', { email: refusal });

      const now = runtime.clock.now().toISOString();
      await runtime.commit((s) => ({
        ...s,
        session: { userId: credential.userId },
        db: {
          ...s.db,
          user_credentials: s.db.user_credentials.map((c) => (c.userId === credential.userId ? { ...c, lastSignInAt: now } : c)),
        },
      }));
      const session = sessionFor(runtime.read());
      if (!session) throw new GatewayError('forbidden', 'This account cannot sign in.');
      return session;
    },

    async signUp(input) {
      await runtime.ready();
      const parsed = signUpSchema.safeParse(input);
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
        throw invalid('The form is not complete.', fields);
      }
      const email = normalizeEmail(parsed.data.email);
      if (runtime.read().db.user_credentials.some((c) => c.email === email)) {
        throw invalid('That email already has an account.', { email: 'email_taken' });
      }
      const salt = newSalt();
      const passwordHash = await hashPassword(parsed.data.password, salt);
      const userId = asId<UserId>(newId('user'));
      const now = runtime.clock.now().toISOString();

      await runtime.commit((s) => {
        // Checked again inside the commit, so two quick submits cannot make two accounts.
        if (s.db.user_credentials.some((c) => c.email === email)) {
          throw invalid('That email already has an account.', { email: 'email_taken' });
        }
        return {
          ...s,
          session: { userId },
          db: {
            ...s.db,
            users: [...s.db.users, { id: userId, displayName: parsed.data.displayName.trim(), createdAt: now }],
            user_roles: [...s.db.user_roles, { userId, role: 'buyer' }],
            account_profiles: [...s.db.account_profiles, newAccountProfile(userId, now)],
            user_credentials: [...s.db.user_credentials, { userId, email, salt, passwordHash, lastSignInAt: now }],
            inbox_messages: [
              ...s.db.inbox_messages,
              {
                id: asId<InboxMessageId>(newId('inbox')),
                userId,
                kind: 'welcome',
                ticketId: null,
                ticketReference: null,
                ticketTitle: null,
                status: null,
                excerpt: null,
                createdAt: now,
                readAt: null,
              },
            ],
          },
        };
      });
      const session = sessionFor(runtime.read());
      if (!session) throw new GatewayError('forbidden', 'The account could not be signed in.');
      return session;
    },

    async signOut() {
      await runtime.commit((s) => ({ ...s, session: { userId: null } }));
    },

    subscribe(listener) {
      let last = keyOf(sessionFor(runtime.read()));
      return runtime.subscribe(() => {
        const session = sessionFor(runtime.read());
        const key = keyOf(session);
        if (key === last) return;
        last = key;
        listener(session);
      });
    },
  };
}
