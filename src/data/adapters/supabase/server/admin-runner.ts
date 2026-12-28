import 'server-only';
import type { AdminFarm } from '@/domain/admin';
import type { Database, FarmerProfileId } from '@/domain/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createDemoAdmin } from '../../demo/admin';
import type { Actor } from '../../../ports/auth';
import type { AdminGateway } from '../../../ports/admin';
import { GatewayError } from '../../../ports/errors';
import { verifiedActor, serviceClient } from './clients';
import { applyWrites, load, loadFarmSnapshot, plannedWrites } from './farm-store';
import { runDailyJobs } from './jobs-runner';
import { snapshotRuntime } from './farmer-runner';
import type { MappedTable } from './tables';

/** Every administrator method, run on the server. */
export const ADMIN_METHODS = [
  'listFarmsForAdmin',
  'getFarmForAdmin',
  'createFarmForFarmer',
  'updateFarmAsAdmin',
  'recordFarmConsent',
  'recordFarmReview',
  'approveFarmRegistration',
  'declineFarmRegistration',
  'listClaimsForAdmin',
  'verifyClaim',
  'removeClaimVerification',
  'listModerationItems',
  'setModeration',
  'getPilotMetrics',
  'listNoResultSearches',
  'getRetentionView',
  'updateRetentionSettings',
  'runRetention',
] as const satisfies readonly (keyof AdminGateway)[];
export type AdminMethod = (typeof ADMIN_METHODS)[number];

/** Methods that only read. Any change they make is refused. */
const READ_ONLY: readonly AdminMethod[] = [
  'listFarmsForAdmin', 'getFarmForAdmin', 'listClaimsForAdmin', 'listModerationItems', 'getPilotMetrics', 'listNoResultSearches', 'getRetentionView',
];
/** Methods that work across farms, and the only tables each may change. */
const ACROSS_FARMS: Partial<Record<AdminMethod, readonly MappedTable[]>> = {
  verifyClaim: ['claims'],
  removeClaimVerification: ['claims'],
  setModeration: ['products', 'farmers_markets', 'pickup_locations'],
};
/** Methods that read every inquiry and every search and preview count. */
const NEEDS_ACTIVITY: readonly AdminMethod[] = ['getPilotMetrics', 'listNoResultSearches', 'getRetentionView', 'updateRetentionSettings'];

/** Every inquiry (no buyer contact), its replies and outcome, and the rolled-up counts. */
async function withActivity(service: SupabaseClient, db: Database): Promise<Database> {
  const inquiries = await load(service, 'inquiries');
  const ids = { in: ['inquiry_id', inquiries.map((i) => i.id as string)] as [string, string[]] };
  const [replies, outcomes, contacts, counts] = await Promise.all([
    load(service, 'inquiry_replies', ids),
    load(service, 'inquiry_outcomes', ids),
    // Only which inquiries still hold a contact, for the retention view; never the contact itself.
    service.from('inquiry_buyer_contacts').select('inquiry_id'),
    load(service, 'aggregate_counts'),
  ]);
  const held = (contacts.data ?? []).map((c) => ({ inquiryId: c.inquiry_id, name: '', phone: null, email: null, message: '' })) as Database['inquiry_buyer_contacts'];
  return { ...db, inquiries, inquiry_replies: replies, inquiry_outcomes: outcomes, inquiry_buyer_contacts: held, aggregate_counts: counts };
}

const RETENTION_COLUMNS = {
  searchEventRetentionDays: 'search_event_retention_days',
  buyerContactRetentionDays: 'buyer_contact_retention_days',
  minimumSampleSize: 'minimum_sample_size',
} as const;

/** The only rows an administrator's profile work may change, and only for the one farm in hand. */
const ADMIN_TABLES: readonly MappedTable[] = [
  'farmer_profiles',
  'farm_public_locations',
  'farm_private_locations',
  'farmer_private_contacts',
];

/** The farm a method works on: its argument, or for a new profile the one it returned. */
function targetFarm(method: AdminMethod, args: unknown[], result: unknown): FarmerProfileId | null {
  if (READ_ONLY.includes(method) || ACROSS_FARMS[method] || method === 'updateRetentionSettings' || method === 'runRetention') return null;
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

  // The scheduled job, run now. It is the same run the daily cron makes.
  if (method === 'runRetention') {
    const result = await runDailyJobs();
    return {
      searchEventsRolledUp: result.searchEventsRolledUp,
      buyerContactsDeleted: result.buyerContactsDeleted,
      inquiriesClosed: result.closedUnanswered + result.closedAfterResponse,
      remindersSent: result.reminders,
    };
  }

  const loaded = await loadFarmSnapshot(service, actor.userId, 'admin');
  const snapshot = NEEDS_ACTIVITY.includes(method) ? { ...loaded, db: await withActivity(service, loaded.db) } : loaded;
  const now = new Date();
  const runtime = snapshotRuntime(snapshot, now);
  // No geocoder yet, and nothing an administrator starts here is sample content.
  const rules = createDemoAdmin(runtime, async () => [], { pointFor: () => null, isDemo: false });
  const self: Actor = { userId: actor.userId, role: 'administrator', farmerProfileId: actor.farmerProfileId };

  const call = rules[method] as (actor: Actor, ...rest: unknown[]) => Promise<unknown>;
  const result = await call(self, ...args);
  const after = runtime.latest();
  if (after === snapshot.db) return result;
  if (READ_ONLY.includes(method)) throw new GatewayError('forbidden', 'Reading cannot change anything.');

  if (method === 'updateRetentionSettings') {
    // Settings are one row; only the three retention values change.
    const changed = Object.fromEntries(
      (Object.keys(RETENTION_COLUMNS) as (keyof typeof RETENTION_COLUMNS)[]).map((k) => [RETENTION_COLUMNS[k], after.settings[k]]),
    );
    const { error } = await service.from('settings').update(changed).eq('singleton', true);
    if (error) throw new GatewayError('not_configured', 'Musoko could not save those settings. Try again.');
    return result;
  }
  const across = ACROSS_FARMS[method];
  if (across) {
    await applyWrites(service, plannedWrites(snapshot, after, null, { allowAccount: false, tables: across, service: true }));
    return result;
  }
  const farmId = targetFarm(method, args, result);
  if (farmId === null) throw new GatewayError('forbidden', 'That change has no farm.');
  await applyWrites(service, plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: ADMIN_TABLES }));
  return result;
}
