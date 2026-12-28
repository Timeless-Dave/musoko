import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BulkRequestInput } from '@/domain/institutions';
import { asId, type Database, type InstitutionId, type UserId } from '@/domain/types';
import { createDemoInstitutions } from '../../demo/institutions';
import { GatewayError } from '../../../ports/errors';
import type { BulkRequestReceipt, InstitutionGateway } from '../../../ports/institutions';
import type { NotificationService } from '../../../ports/notifications';
import { serviceClient } from './clients';
import { applyWrites, load, loadFarmSnapshot, plannedWrites, type FarmSnapshot } from './farm-store';
import { snapshotRuntime } from './farmer-runner';
import { heldNotifications } from './notify';
import { checkSignals, senderKey, withFarmOptions } from './inquiry-runner';
import { tokenHash, type MappedTable } from './tables';

/**
 * Institutional buyers on the server, with the demo's rules. An organisation
 * has no account: whoever holds its private edit link may change that one
 * profile. The link's token is checked by its hash and never stored.
 */
export const INSTITUTION_METHODS = [
  'listPublicInstitutions',
  'registerInstitution',
  'getOwnInstitution',
  'updateOwnInstitution',
  'addInstitutionNeed',
  'removeInstitutionNeed',
] as const satisfies readonly (keyof InstitutionGateway)[];
export type InstitutionMethod = (typeof INSTITUTION_METHODS)[number];

const PROFILE_TABLES: readonly MappedTable[] = ['institutions', 'institution_contacts', 'institution_needs'];
const ORDER_TABLES: readonly MappedTable[] = ['inquiries', 'inquiry_buyer_contacts', 'inbox_messages'];
/** Profile work sends nothing. */
const none: NotificationService = { send: async () => ({ id: 'not-sent', accepted: false }) };
const NOBODY = asId<UserId>('__nobody__');
const isToken = (v: unknown): v is string => typeof v === 'string' && v.length >= 16 && v.length <= 200;

/** Reference data, every institution's public facts, and, for a valid link, that one organisation's contact. */
async function snapshotFor(service: SupabaseClient, token: string | null): Promise<{ snapshot: FarmSnapshot; ownId: InstitutionId | null }> {
  const base = await loadFarmSnapshot(service, NOBODY);
  let institutions = base.db.institutions;
  let ownId: InstitutionId | null = null;
  let contacts: Database['institution_contacts'] = [];
  if (token) {
    const { data } = await service.from('institutions').select('id').eq('edit_token_hash', tokenHash(token)).limit(1);
    ownId = (data?.[0]?.id as InstitutionId | undefined) ?? null;
    if (ownId) {
      // The rules find the organisation by its token, so the one the link proved carries it in memory.
      institutions = institutions.map((i) => (i.id === ownId ? { ...i, editToken: token } : i));
      contacts = await load(service, 'institution_contacts', { eq: ['institution_id', ownId] });
    }
  }
  return { snapshot: { ...base, db: { ...base.db, institutions, institution_contacts: contacts } }, ownId };
}

export async function runInstitutionMethod(method: InstitutionMethod, args: unknown[]): Promise<unknown> {
  if (!INSTITUTION_METHODS.includes(method)) throw new GatewayError('forbidden', 'That is not an institution action.');
  const token = method === 'listPublicInstitutions' || method === 'registerInstitution' ? null : args[0];
  if (token !== null && !isToken(token)) {
    if (method === 'getOwnInstitution') return null;
    throw new GatewayError('not_found', 'That organisation profile was not found.');
  }
  const service = serviceClient();
  const { snapshot, ownId } = await snapshotFor(service, token);
  if (token !== null && !ownId) {
    if (method === 'getOwnInstitution') return null;
    throw new GatewayError('not_found', 'That organisation profile was not found.');
  }

  const runtime = snapshotRuntime(snapshot, new Date());
  const rules = createDemoInstitutions(runtime, none);
  const call = rules[method] as (...rest: unknown[]) => Promise<unknown>;
  const result = await call(...args);
  const after = runtime.latest();
  if (after === snapshot.db) return result;
  if (method === 'listPublicInstitutions' || method === 'getOwnInstitution') throw new GatewayError('forbidden', 'Reading cannot change anything.');

  // Every row written belongs to the one organisation: the one the link proved, or the one just registered.
  const target = method === 'registerInstitution' ? (result as { institutionId: string }).institutionId : ownId;
  const writes = plannedWrites(snapshot, after, null, { allowAccount: false, tables: PROFILE_TABLES, service: true });
  const ofTarget = (r: Record<string, unknown>) => (r.institution_id ?? r.id) === target;
  if (!writes.every((w) => [...w.upserts, ...w.deletes].every(ofTarget))) {
    throw new GatewayError('forbidden', 'That change reaches beyond this organisation.');
  }
  if (method === 'registerInstitution' && after.institutions.length !== snapshot.db.institutions.length + 1) {
    throw new GatewayError('forbidden', 'Registering adds one organisation.');
  }
  await applyWrites(service, writes);
  return result;
}

/** A bulk order: one inquiry per line, each to its farm, with the same checks as a single inquiry. */
export async function runBulkRequest(input: BulkRequestInput, rawSignals: unknown): Promise<BulkRequestReceipt> {
  const signals = checkSignals(rawSignals);
  const lines = Array.isArray((input as { lines?: unknown } | null)?.lines) ? (input as { lines: unknown[] }).lines : [];
  const farmIds = [...new Set(lines.map((l) => (l as { farmerProfileId?: unknown })?.farmerProfileId).filter((v): v is string => typeof v === 'string' && v.length <= 100))];
  if (farmIds.length === 0 || farmIds.length > 20) throw new GatewayError('invalid', 'The order is not complete.', { fields: { lines: 'required' } });

  const service = serviceClient();
  const key = await senderKey();
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const [{ snapshot: base }, attempts] = await Promise.all([
    snapshotFor(service, null),
    service.from('inquiry_attempts').select('at').eq('key_hash', key).gte('at', dayAgo),
  ]);
  if (attempts.error) throw new GatewayError('not_configured', 'Musoko could not check that order. Try again.');
  let db: Database = { ...base.db, inquiries: [], inquiry_outcomes: [], farmer_pickup_options: [], farmer_market_links: [] };
  for (const farmId of farmIds) {
    const one = await withFarmOptions(service, base.db, farmId);
    db = { ...db, farmer_pickup_options: [...db.farmer_pickup_options, ...one.farmer_pickup_options], farmer_market_links: [...db.farmer_market_links, ...one.farmer_market_links] };
  }
  // Each farm's own contact, so its farmer can be told. Read only: not among the tables an order writes.
  db = { ...db, farmer_private_contacts: await load(service, 'farmer_private_contacts', { in: ['farmer_profile_id', [...farmIds]] }) };
  const snapshot: FarmSnapshot = { ...base, db };
  const runtime = snapshotRuntime(snapshot, now, (attempts.data ?? []).map((a) => ({ key, at: a.at as string })));
  const notices = heldNotifications();
  const receipt = await createDemoInstitutions(runtime, notices).submitBulkRequest(input, { ...signals, sessionKey: key });

  const after = runtime.latest();
  if (after.inquiries.length !== lines.length || after.inquiry_buyer_contacts.length !== lines.length) {
    throw new GatewayError('forbidden', 'An order stores one inquiry per line.');
  }
  const writes = plannedWrites(snapshot, after, null, { allowAccount: false, tables: ORDER_TABLES, service: true });
  // Only new rows: an order never changes an inquiry or a message that was already there.
  const isNew = (table: MappedTable, r: Record<string, unknown>) =>
    table === 'inbox_messages' ? !snapshot.db.inbox_messages.some((m) => m.id === r.id) : !snapshot.db.inquiries.some((i) => i.id === (r.inquiry_id ?? r.id));
  if (!writes.every((w) => w.deletes.length === 0 && w.upserts.every((r) => isNew(w.table, r)))) {
    throw new GatewayError('forbidden', 'An order only adds new inquiries.');
  }
  await applyWrites(service, writes);
  await service.from('inquiry_attempts').insert({ key_hash: key, at: now.toISOString() });
  await service.from('inquiry_attempts').delete().lt('at', dayAgo);
  // Stored: now each farmer and the buyer can be told.
  await notices.flush();
  return receipt;
}
