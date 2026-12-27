import 'server-only';
import type { AdminFarm } from '@/domain/admin';
import type { FarmerProfileId } from '@/domain/types';
import { createDemoAdmin } from '../../demo/admin';
import type { Actor } from '../../../ports/auth';
import type { AdminGateway } from '../../../ports/admin';
import { GatewayError } from '../../../ports/errors';
import { verifiedActor, serviceClient } from './clients';
import { applyWrites, loadFarmSnapshot, plannedWrites } from './farm-store';
import { snapshotRuntime } from './farmer-runner';
import type { MappedTable } from './tables';

/**
 * The administrator methods live so far: the farm profiles, from the
 * registration queue to approval. Claims, moderation, metrics and retention
 * follow; until then the live gateway answers "not on the live service yet".
 */
export const ADMIN_METHODS = [
  'listFarmsForAdmin',
  'getFarmForAdmin',
  'createFarmForFarmer',
  'updateFarmAsAdmin',
  'recordFarmConsent',
  'recordFarmReview',
  'approveFarmRegistration',
  'declineFarmRegistration',
] as const satisfies readonly (keyof AdminGateway)[];
export type AdminMethod = (typeof ADMIN_METHODS)[number];

/** The only rows an administrator's profile work may change, and only for the one farm in hand. */
const ADMIN_TABLES: readonly MappedTable[] = [
  'farmer_profiles',
  'farm_public_locations',
  'farm_private_locations',
  'farmer_private_contacts',
];

/** The farm a method works on: its argument, or for a new profile the one it returned. */
function targetFarm(method: AdminMethod, args: unknown[], result: unknown): FarmerProfileId | null {
  if (method === 'listFarmsForAdmin') return null;
  if (method === 'createFarmForFarmer') return (result as AdminFarm).profile.id;
  return args[0] as FarmerProfileId;
}

/**
 * Runs one administrator method on the server: verify the caller is an
 * administrator on record, load every farm, run the demo's admin rules, and
 * write back only the profile rows of the one farm the method was about.
 */
export async function runAdminMethod(method: AdminMethod, args: unknown[]): Promise<unknown> {
  if (!ADMIN_METHODS.includes(method)) throw new GatewayError('forbidden', 'That is not an administrator action.');
  const service = serviceClient();
  const actor = await verifiedActor(service);
  // Checked before anything private is read; the rules check again on the snapshot.
  if (actor.role !== 'administrator') throw new GatewayError('forbidden', 'Only an administrator can do this.');

  const snapshot = await loadFarmSnapshot(service, actor.userId, 'admin');
  const now = new Date();
  const runtime = snapshotRuntime(snapshot, now);
  // No geocoder yet, and nothing an administrator starts here is sample content.
  const rules = createDemoAdmin(runtime, async () => [], { pointFor: () => null, isDemo: false });
  const self: Actor = { userId: actor.userId, role: 'administrator', farmerProfileId: actor.farmerProfileId };

  const call = rules[method] as (actor: Actor, ...rest: unknown[]) => Promise<unknown>;
  const result = await call(self, ...args);
  const after = runtime.latest();
  if (after !== snapshot.db) {
    const farmId = targetFarm(method, args, result);
    if (farmId === null) throw new GatewayError('forbidden', 'Reading the list cannot change anything.');
    await applyWrites(service, plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: ADMIN_TABLES }));
  }
  return result;
}
