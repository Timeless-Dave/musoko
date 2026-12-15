import { z } from 'zod';
import type {
  AccountProfile,
  AccountStatus,
  AccountType,
  CommunityId,
  InstitutionKind,
  IsoDateTime,
  UserId,
  UserRole,
} from '../types';

/**
 * Accounts: signing up, signing in, and onboarding. Individuals and businesses
 * (hospitals, schools, restaurants and the like) both buy; a farmer sells; an
 * administrator runs Musoko and is never chosen at onboarding. Messages are
 * codes; the words live in src/content/copy.ts.
 */

export const ACCOUNT_LIMITS = { nameMax: 80, organizationMax: 120, emailMax: 160, passwordMin: 8, passwordMax: 200 } as const;

/** The three a person can choose. Administrators are made by Musoko, not chosen. */
export const SELF_SERVE_ACCOUNT_TYPES = ['individual', 'business', 'farmer'] as const satisfies readonly AccountType[];
export const BUSINESS_KINDS = ['hospital', 'school', 'restaurant', 'university', 'food_pantry', 'other'] as const satisfies readonly InstitutionKind[];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type AccountErrorCode =
  | 'name_required'
  | 'name_too_long'
  | 'email_invalid'
  | 'password_too_short'
  | 'password_too_long'
  | 'email_taken'
  | 'credentials_wrong'
  | 'account_suspended'
  | 'account_removed'
  | 'type_required'
  | 'kind_required'
  | 'organization_required'
  | 'organization_too_long'
  | 'town_required'
  | 'farm_exists'
  | 'reason_required'
  | 'own_account';

export const signUpSchema = z.object({
  displayName: z.string().trim().min(1, 'name_required').max(ACCOUNT_LIMITS.nameMax, 'name_too_long'),
  email: z.string().trim().max(ACCOUNT_LIMITS.emailMax, 'email_invalid').regex(EMAIL, 'email_invalid'),
  password: z.string().min(ACCOUNT_LIMITS.passwordMin, 'password_too_short').max(ACCOUNT_LIMITS.passwordMax, 'password_too_long'),
});
export type SignUpInput = z.input<typeof signUpSchema>;

export const signInSchema = z.object({
  email: z.string().trim().regex(EMAIL, 'email_invalid'),
  password: z.string().min(1, 'credentials_wrong'),
});
export type SignInInput = z.input<typeof signInSchema>;

/**
 * Onboarding. A business names the organization and says what kind it is; an
 * individual or farmer need not. The town is optional for everyone: it only
 * sets which farms are shown first.
 */
export const onboardingSchema = z
  .object({
    accountType: z.enum(SELF_SERVE_ACCOUNT_TYPES, 'type_required'),
    businessKind: z.enum(BUSINESS_KINDS).nullable(),
    organizationName: z.string().trim().max(ACCOUNT_LIMITS.organizationMax, 'organization_too_long').nullable(),
    communityId: z.string().min(1).nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.accountType !== 'business') return;
    if (!v.businessKind) ctx.addIssue({ code: 'custom', path: ['businessKind'], message: 'kind_required' });
    if (!v.organizationName) ctx.addIssue({ code: 'custom', path: ['organizationName'], message: 'organization_required' });
  });
export type OnboardingInput = z.input<typeof onboardingSchema>;

/** What a business keeps and an individual or farmer drops, so a changed mind leaves nothing stale. */
export function applyOnboarding(profile: AccountProfile, input: z.output<typeof onboardingSchema>, now: IsoDateTime): AccountProfile {
  const business = input.accountType === 'business';
  return {
    ...profile,
    accountType: input.accountType,
    businessKind: business ? input.businessKind : null,
    organizationName: business ? input.organizationName : null,
    communityId: (input.communityId as CommunityId | null) ?? null,
    onboardedAt: profile.onboardedAt ?? now,
  };
}

/** The role the gateway checks. Individuals and businesses are both buyers. */
export function roleForAccountType(type: AccountType): UserRole {
  if (type === 'farmer') return 'farmer';
  if (type === 'administrator') return 'administrator';
  return 'buyer';
}

/** Null when the person may sign in, else why not. */
export function signInRefusal(status: AccountStatus): AccountErrorCode | null {
  if (status === 'suspended') return 'account_suspended';
  if (status === 'removed') return 'account_removed';
  return null;
}

export function newAccountProfile(userId: UserId, now: IsoDateTime): AccountProfile {
  return {
    userId,
    accountType: null,
    businessKind: null,
    organizationName: null,
    communityId: null,
    status: 'active',
    statusReason: null,
    statusChangedAt: null,
    onboardedAt: null,
    createdAt: now,
  };
}

export interface LandingFacts {
  role: UserRole;
  onboarded: boolean;
  hasFarm: boolean;
}

/** Where a person goes after signing in, unless they were sent to sign in from somewhere. */
export function landingPath({ role, onboarded, hasFarm }: LandingFacts): string {
  if (role === 'administrator') return '/admin';
  if (!onboarded) return '/onboarding';
  if (role === 'farmer') return hasFarm ? '/dashboard' : '/join';
  return '/account';
}

/**
 * The `next` a sign-in page may follow: a path on this site only. Anything
 * else (another site, a protocol-relative URL) is dropped, so a link cannot
 * send a person who just signed in somewhere else.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next.startsWith('/login') || next.startsWith('/signup')) return null;
  return next;
}

/** Which areas a role may open. The gateway checks again; this only decides what to show. */
export function canOpenArea(area: 'account' | 'dashboard' | 'admin', role: UserRole): boolean {
  if (area === 'account') return true;
  if (area === 'dashboard') return role === 'farmer';
  return role === 'administrator';
}

export const ACCOUNT_STATUSES = ['active', 'suspended', 'removed'] as const satisfies readonly AccountStatus[];
/** Suspending or removing someone needs a reason they will read. Restoring does not. */
export const accountStatusSchema = z
  .object({
    status: z.enum(ACCOUNT_STATUSES),
    reason: z.string().trim().max(400, 'too_long'),
  })
  .superRefine((v, ctx) => {
    if (v.status !== 'active' && !v.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'reason_required' });
  });
export type AccountStatusInput = z.input<typeof accountStatusSchema>;
