import {
  asId,
  type AccountProfile,
  type FarmerProfileId,
  type User,
  type UserCredential,
  type UserId,
  type UserRole,
  type UserRoleAssignment,
} from '@/domain/types';
import { daysAgo } from './time';

export const DEMO_FARMER_USER_ID = asId<UserId>('user-demo-farmer');
export const DEMO_BUYER_USER_ID = asId<UserId>('user-demo-buyer');
export const DEMO_BUSINESS_USER_ID = asId<UserId>('user-demo-business');
export const DEMO_ADMIN_USER_ID = asId<UserId>('user-demo-admin');
export const DEMO_FARM_ID = asId<FarmerProfileId>('farm-01');

export const DEMO_ACCOUNTS: Record<UserRole, { userId: UserId; farmerProfileId: FarmerProfileId | null }> = {
  buyer: { userId: DEMO_BUYER_USER_ID, farmerProfileId: null },
  farmer: { userId: DEMO_FARMER_USER_ID, farmerProfileId: DEMO_FARM_ID },
  administrator: { userId: DEMO_ADMIN_USER_ID, farmerProfileId: null },
};

/**
 * Sign-ins for the local adapter, so each interface can be opened before
 * Supabase is connected. They exist only in the browser store; live mode uses
 * Supabase Auth and none of these accounts exist there. The hashes are PBKDF2
 * (SHA-256, 100,000 rounds) of the passwords below with the given salt.
 */
export const LOCAL_SIGN_INS = [
  { role: 'administrator', email: 'admin@musoko.local', password: 'musoko-admin' },
  { role: 'farmer', email: 'farmer@musoko.local', password: 'musoko-farmer' },
  { role: 'individual', email: 'buyer@musoko.local', password: 'musoko-buyer' },
  { role: 'business', email: 'business@musoko.local', password: 'musoko-business' },
] as const;

export function buildUsers(now: Date): {
  users: User[];
  roles: UserRoleAssignment[];
  accounts: AccountProfile[];
  credentials: UserCredential[];
} {
  const account = (userId: UserId, days: number, extra: Partial<AccountProfile>): AccountProfile => ({
    userId,
    accountType: null,
    businessKind: null,
    organizationName: null,
    communityId: null,
    status: 'active',
    statusReason: null,
    statusChangedAt: null,
    onboardedAt: daysAgo(now, days),
    createdAt: daysAgo(now, days),
    ...extra,
  });
  return {
    users: [
      { id: DEMO_FARMER_USER_ID, displayName: 'Odell Fairweather', createdAt: daysAgo(now, 140) },
      { id: DEMO_BUYER_USER_ID, displayName: 'Renata Voss', createdAt: daysAgo(now, 90) },
      { id: DEMO_BUSINESS_USER_ID, displayName: 'Marcus Bell', createdAt: daysAgo(now, 60) },
      { id: DEMO_ADMIN_USER_ID, displayName: 'Musoko team', createdAt: daysAgo(now, 200) },
    ],
    roles: [
      { userId: DEMO_FARMER_USER_ID, role: 'farmer' },
      { userId: DEMO_BUYER_USER_ID, role: 'buyer' },
      { userId: DEMO_BUSINESS_USER_ID, role: 'buyer' },
      { userId: DEMO_ADMIN_USER_ID, role: 'administrator' },
    ],
    accounts: [
      account(DEMO_FARMER_USER_ID, 140, { accountType: 'farmer' }),
      account(DEMO_BUYER_USER_ID, 90, { accountType: 'individual' }),
      account(DEMO_BUSINESS_USER_ID, 60, { accountType: 'business', businessKind: 'restaurant', organizationName: 'Levee Street Kitchen' }),
      account(DEMO_ADMIN_USER_ID, 200, { accountType: 'administrator' }),
    ],
    credentials: [
      {
        userId: DEMO_ADMIN_USER_ID,
        email: 'admin@musoko.local',
        salt: 'seed-admin-salt',
        passwordHash: 'cf4d065acea9090267e57f1337a647f3eb3a1a03a030dfedf44dabfe6964ab60',
        lastSignInAt: null,
      },
      {
        userId: DEMO_FARMER_USER_ID,
        email: 'farmer@musoko.local',
        salt: 'seed-farmer-salt',
        passwordHash: '8a6bdb966762684ed3ad84df31ce5e031b9055fce0c2f5ddebdd29b893e239a3',
        lastSignInAt: null,
      },
      {
        userId: DEMO_BUYER_USER_ID,
        email: 'buyer@musoko.local',
        salt: 'seed-buyer-salt',
        passwordHash: 'd9a16e54f1f283efcb83fae700803c7fb9cfbda40507f2b11a2fdbd19dde8899',
        lastSignInAt: null,
      },
      {
        userId: DEMO_BUSINESS_USER_ID,
        email: 'business@musoko.local',
        salt: 'seed-business-salt',
        passwordHash: '0de76602ca23d0465b7cbf83051036181468517dd30bffab9c072ef841cb50bf',
        lastSignInAt: null,
      },
    ],
  };
}
