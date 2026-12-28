import 'server-only';
import { buildRegisteredFarm, droppedPhotos, farmPhotoSrcs, parseRegistration } from '@/domain/farmer';
import { asId, type Database, type FarmerProfileId } from '@/domain/types';
import { newId } from '@/lib/ids';
import { createDemoFarmer } from '../../demo/farmer';
import type { DemoRuntime, DemoState } from '../../demo/store';
import type { Actor } from '../../../ports/auth';
import { GatewayError } from '../../../ports/errors';
import type { FarmerGateway, RegistrationReceipt } from '../../../ports/farmer';
import { verifiedActor, serviceClient } from './clients';
import { applyWrites, loadFarmSnapshot, plannedWrites, type FarmSnapshot } from './farm-store';
import { deleteStoredPhotos, isLivePhoto } from './photo-store';
import type { MappedTable } from './tables';

/** The farmer methods the browser may ask the server to run. Each takes the actor first. */
export const FARMER_METHODS = [
  'getOwnFarm',
  'updateOwnProfile',
  'updateOwnPrivacy',
  'setOwnClaims',
  'setOwnPickupOptions',
  'setOwnPublication',
  'approveOwnProfile',
  'confirmOwnReview',
  'listOwnListings',
  'createListing',
  'updateListing',
  'removeListing',
  'farmerSetAvailability',
  'getFarmerNumbers',
  'getFarmerPlanning',
] as const satisfies readonly (keyof FarmerGateway)[];
export type FarmerMethod = (typeof FARMER_METHODS)[number];

/** What a farmer's own profile and listing work may change. Inquiries have their own runner. */
const FARMER_TABLES: readonly MappedTable[] = [
  'farmer_profiles', 'farm_public_locations', 'farm_private_locations', 'farmer_private_contacts', 'claims',
  'farmer_pickup_options', 'farmer_market_links', 'products', 'product_availability', 'product_availability_history',
  'product_quantities',
];

/** A runtime over one snapshot: the farmer rules read and change it in memory. */
export function snapshotRuntime(
  snapshot: FarmSnapshot,
  now: Date,
  inquiryAttempts: DemoState['inquiryAttempts'] = [],
): DemoRuntime & { latest(): Database } {
  let state: DemoState = {
    schemaVersion: 0,
    seededAt: now.toISOString(),
    db: snapshot.db,
    session: { userId: snapshot.userId },
    outbox: [],
    notice: null,
    inquiryAttempts,
  };
  return {
    ready: async () => undefined,
    read: () => state,
    commit: async (change) => {
      state = change(state);
    },
    reset: async () => undefined,
    subscribe: () => () => undefined,
    clock: { now: () => now },
    latest: () => state.db,
  };
}

/**
 * Runs one farmer method on the server: verify the caller, load their farm,
 * run the same rules the demo runs, and write back only this farm's rows.
 */
export async function runFarmerMethod(method: FarmerMethod, args: unknown[]): Promise<unknown> {
  if (!FARMER_METHODS.includes(method)) throw new GatewayError('forbidden', 'That is not a farmer action.');
  const service = serviceClient();
  const actor = await verifiedActor(service);
  const snapshot = await loadFarmSnapshot(service, actor.userId);
  const now = new Date();
  const runtime = snapshotRuntime(snapshot, now);
  // No geocoder yet: an address is kept privately and the pin stays at the town centre.
  // Photos must be ones stored in this farm's folder of the bucket (or already on the farm).
  const rules = createDemoFarmer(runtime, { pointFor: () => null, isStoredPhoto: isLivePhoto });
  const self: Actor = { userId: actor.userId, role: actor.role, farmerProfileId: snapshot.farmId };

  const call = rules[method] as (actor: Actor, ...rest: unknown[]) => Promise<unknown>;
  const result = await call(self, ...args);
  const after = runtime.latest();
  const writes = plannedWrites(snapshot, after, snapshot.farmId, { allowAccount: false, tables: FARMER_TABLES });
  await applyWrites(service, writes);
  // Once the save is stored, files the farm no longer shows anywhere can go.
  if (snapshot.farmId) await deleteStoredPhotos(service, droppedPhotos(farmPhotoSrcs(snapshot.db, snapshot.farmId), farmPhotoSrcs(after, snapshot.farmId)));
  return result;
}

/** Registration: the signed-in account becomes a farmer's, with a farm waiting for review. */
export async function runRegistration(input: unknown): Promise<RegistrationReceipt> {
  const service = serviceClient();
  const actor = await verifiedActor(service);
  const parsed = parseRegistration(input as never);
  if (!parsed.ok) throw new GatewayError('invalid', 'The registration is not complete.', { fields: parsed.fields });
  const snapshot = await loadFarmSnapshot(service, actor.userId);
  if (snapshot.farmId) throw new GatewayError('invalid', 'This account already has a farm.');
  const values = parsed.value;
  const community = snapshot.db.communities.find((c) => c.id === values.communityId);
  if (!community) throw new GatewayError('invalid', 'Choose a town from the list.', { fields: { communityId: 'community_required' } });

  const now = new Date();
  const profileId = asId<FarmerProfileId>(newId('farm'));
  const built = buildRegisteredFarm({
    values,
    community,
    userId: actor.userId,
    profileId,
    takenSlugs: snapshot.db.farmer_profiles.map((f) => f.slug),
    now,
    isDemo: false,
    exactPoint: null,
  });
  const db = snapshot.db;
  const nowIso = now.toISOString();
  const after: Database = {
    ...db,
    user_roles: [...db.user_roles.filter((r) => !(r.userId === actor.userId && r.role === 'buyer')), built.role],
    account_profiles: db.account_profiles.map((a) =>
      a.userId === actor.userId
        ? { ...a, accountType: 'farmer' as const, businessKind: null, organizationName: null, onboardedAt: a.onboardedAt ?? nowIso }
        : a,
    ),
    farmer_profiles: [...db.farmer_profiles, built.profile],
    farm_public_locations: [...db.farm_public_locations, built.publicLocation],
    farm_private_locations: built.privateLocation ? [...db.farm_private_locations, built.privateLocation] : db.farm_private_locations,
    farmer_private_contacts: [...db.farmer_private_contacts, built.contact],
  };
  // An administrator keeps their role; nobody becomes one here.
  if (actor.role === 'administrator') after.user_roles = db.user_roles;
  if (after.user_roles.some((r) => r.role === 'administrator' && !db.user_roles.some((b) => b.userId === r.userId && b.role === 'administrator'))) {
    throw new GatewayError('forbidden', 'Registration cannot make an administrator.');
  }
  await applyWrites(service, plannedWrites(snapshot, after, profileId, { allowAccount: true }));
  return { farmerProfileId: profileId, userId: actor.userId };
}
