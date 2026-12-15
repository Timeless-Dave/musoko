import { describe, expect, it } from 'vitest';
import { asId, type UserId } from '../types';
import {
  accountStatusSchema,
  applyOnboarding,
  landingPath,
  newAccountProfile,
  normalizeEmail,
  onboardingSchema,
  roleForAccountType,
  safeNextPath,
  signInRefusal,
  signUpSchema,
} from './index';

const NOW = '2026-12-13T10:00:00.000Z';
const codes = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));

describe('sign-up', () => {
  it('accepts a name, an email and a password of eight or more', () => {
    expect(signUpSchema.safeParse({ displayName: 'Ada', email: 'ada@example.org', password: '12345678' }).success).toBe(true);
  });
  it('names each problem with a code', () => {
    const result = signUpSchema.safeParse({ displayName: ' ', email: 'not-an-email', password: 'short' });
    expect(codes(result)).toEqual({ displayName: 'name_required', email: 'email_invalid', password: 'password_too_short' });
  });
  it('compares emails without case or spaces', () => {
    expect(normalizeEmail('  Ada@Example.ORG ')).toBe('ada@example.org');
  });
});

describe('onboarding', () => {
  it('needs a kind and a name from a business', () => {
    const result = onboardingSchema.safeParse({ accountType: 'business', businessKind: null, organizationName: null, communityId: null });
    expect(codes(result)).toEqual({ businessKind: 'kind_required', organizationName: 'organization_required' });
  });
  it('asks nothing more of an individual', () => {
    expect(onboardingSchema.safeParse({ accountType: 'individual', businessKind: null, organizationName: null, communityId: null }).success).toBe(true);
  });
  it('does not let anyone choose to be an administrator', () => {
    expect(onboardingSchema.safeParse({ accountType: 'administrator', businessKind: null, organizationName: null, communityId: null }).success).toBe(false);
  });
  it('drops business details when the person is not a business, and keeps the first onboarding day', () => {
    const profile = { ...newAccountProfile(asId<UserId>('u1'), NOW), businessKind: 'hospital' as const, organizationName: 'X', onboardedAt: '2026-01-01T00:00:00.000Z' };
    const parsed = onboardingSchema.parse({ accountType: 'individual', businessKind: 'hospital', organizationName: 'X', communityId: null });
    const next = applyOnboarding(profile, parsed, NOW);
    expect(next).toMatchObject({ accountType: 'individual', businessKind: null, organizationName: null, onboardedAt: '2026-01-01T00:00:00.000Z' });
  });
});

describe('roles and landing', () => {
  it('makes individuals and businesses buyers', () => {
    expect(roleForAccountType('individual')).toBe('buyer');
    expect(roleForAccountType('business')).toBe('buyer');
    expect(roleForAccountType('farmer')).toBe('farmer');
  });
  it('sends each person to their own interface', () => {
    expect(landingPath({ role: 'administrator', onboarded: false, hasFarm: false })).toBe('/admin');
    expect(landingPath({ role: 'buyer', onboarded: false, hasFarm: false })).toBe('/onboarding');
    expect(landingPath({ role: 'buyer', onboarded: true, hasFarm: false })).toBe('/account');
    expect(landingPath({ role: 'farmer', onboarded: true, hasFarm: false })).toBe('/join');
    expect(landingPath({ role: 'farmer', onboarded: true, hasFarm: true })).toBe('/dashboard');
  });
  it('follows only a path on this site after sign-in', () => {
    expect(safeNextPath('/account/support')).toBe('/account/support');
    expect(safeNextPath('https://elsewhere.example')).toBeNull();
    expect(safeNextPath('//elsewhere.example')).toBeNull();
    expect(safeNextPath('/\\elsewhere.example')).toBeNull();
    expect(safeNextPath('/login')).toBeNull();
    expect(safeNextPath(null)).toBeNull();
  });
});

describe('account status', () => {
  it('refuses sign-in to suspended and removed accounts', () => {
    expect(signInRefusal('active')).toBeNull();
    expect(signInRefusal('suspended')).toBe('account_suspended');
    expect(signInRefusal('removed')).toBe('account_removed');
  });
  it('needs a reason to suspend or remove, not to restore', () => {
    expect(accountStatusSchema.safeParse({ status: 'suspended', reason: '' }).success).toBe(false);
    expect(accountStatusSchema.safeParse({ status: 'active', reason: '' }).success).toBe(true);
  });
});
