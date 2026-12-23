import type { SignInInput, SignUpInput } from '@/domain/accounts';
import type { AccountType, FarmerProfileId, UserId, UserRole } from '@/domain/types';

export interface Session {
  user: { id: UserId; displayName: string; email: string };
  role: UserRole;
  farmerProfileId: FarmerProfileId | null;
  /** Null until onboarding is finished. */
  accountType: AccountType | null;
  onboarded: boolean;
}
export type Actor = Pick<Session, 'role' | 'farmerProfileId'> & { userId: UserId };

/**
 * Who is signed in. The local adapter keeps accounts in this browser; the live
 * adapter wraps Supabase Auth with the same methods.
 *
 * signIn rejects with GatewayError `invalid` and a field code: `credentials_wrong`
 * (one answer for an unknown email and a wrong password, so the form cannot be
 * used to find out who has an account), `account_suspended` or `account_removed`.
 * signUp rejects with `invalid` and `email_taken` or the schema's codes.
 */
export interface AuthService {
  getSession(): Promise<Session | null>;
  signIn(input: SignInInput): Promise<Session>;
  /** Creates the account and signs it in. Onboarding comes next. */
  signUp(input: SignUpInput): Promise<Session>;
  signOut(): Promise<void>;
  subscribe(listener: (session: Session | null) => void): () => void;
}
