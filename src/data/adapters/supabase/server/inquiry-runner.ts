import 'server-only';
import { createHmac } from 'node:crypto';
import { headers } from 'next/headers';
import type { BuyerInquiryView, InquiryRequestInput, InquirySignals } from '@/domain/inquiry';
import { asId, type Database, type Inquiry, type UserId } from '@/domain/types';
import { createDemoInquiries } from '../../demo/inquiries';
import type { Actor } from '../../../ports/auth';
import { GatewayError } from '../../../ports/errors';
import type { InquiryGateway, InquiryReceipt } from '../../../ports/inquiries';
import type { NotificationService } from '../../../ports/notifications';
import { serviceClient, verifiedActor } from './clients';
import { heldNotifications } from './notify';
import { applyWrites, load, loadFarmSnapshot, plannedWrites, type FarmSnapshot } from './farm-store';
import { snapshotRuntime } from './farmer-runner';
import type { MappedTable } from './tables';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Buyer inquiries on the server, with the demo's inquiry rules. Buyers are not
 * signed in: sending one and reading its status page take no session, only the
 * status token. Everything a farmer or administrator does is checked against
 * the session first.
 *
 * Texts and emails (the farmer's "new inquiry", the buyer's confirmation and
 * reply) are built by the rules but not sent yet: there is no SMS or email
 * provider on the live service. The farmer hears in their Musoko inbox, which
 * names only what was asked about, and the buyer on their status page. Notices
 * are never logged: they carry phone numbers.
 */
/** Reads send nothing. */
const readsOnly: NotificationService = { send: async () => ({ id: 'not-sent', accepted: false }) };

/** No account: the snapshot holds no one's private rows. */
const NOBODY = asId<UserId>('__nobody__');

export const SIGNED_IN_INQUIRY_METHODS = ['listInquiriesForActor', 'replyToInquiry', 'recordInquiryOutcome', 'fileInquiry'] as const satisfies readonly (keyof InquiryGateway)[];
export type SignedInInquiryMethod = (typeof SIGNED_IN_INQUIRY_METHODS)[number];

/** A new inquiry writes exactly these; a farmer's work on one writes these. */
const SUBMIT_TABLES: readonly MappedTable[] = ['inquiries', 'inquiry_buyer_contacts', 'inbox_messages'];
const FARMER_INQUIRY_TABLES: readonly MappedTable[] = ['inquiries', 'inquiry_replies', 'inquiry_outcomes', 'inquiry_folders'];

/** The rows that hang off a set of inquiries: buyer contact, replies, outcome, folder. */
async function withInquiries(service: SupabaseClient, db: Database, inquiries: Inquiry[]): Promise<Database> {
  const ids = { in: ['inquiry_id', inquiries.map((i) => i.id as string)] as [string, string[]] };
  const [contacts, replies, outcomes, folders] = await Promise.all([
    load(service, 'inquiry_buyer_contacts', ids),
    load(service, 'inquiry_replies', ids),
    load(service, 'inquiry_outcomes', ids),
    load(service, 'inquiry_folders', ids),
  ]);
  return { ...db, inquiries, inquiry_buyer_contacts: contacts, inquiry_replies: replies, inquiry_outcomes: outcomes, inquiry_folders: folders };
}

/**
 * The public ways to get one farm's food (its pickup options and market links).
 * A snapshot for nobody holds no farm's own rows, so the farm being contacted is added.
 */
export async function withFarmOptions(service: SupabaseClient, db: Database, farmId: string): Promise<Database> {
  const byFarm = { eq: ['farmer_profile_id', farmId] as [string, string] };
  const [options, links] = await Promise.all([load(service, 'farmer_pickup_options', byFarm), load(service, 'farmer_market_links', byFarm)]);
  return { ...db, farmer_pickup_options: options, farmer_market_links: links };
}

/** The rate-limit key: a keyed hash of the sender's network address. The address is never stored. */
export async function senderKey(): Promise<string> {
  const list = await headers();
  const address = list.get('x-forwarded-for')?.split(',')[0]?.trim() || list.get('x-real-ip') || 'unknown';
  return createHmac('sha256', process.env.SUPABASE_SECRET_KEY ?? '').update(`inquiry:${address}`).digest('hex');
}

const isString = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;

export function checkSignals(value: unknown): InquirySignals {
  const s = (value ?? {}) as Record<string, unknown>;
  if (!isString(s.honeypot, 500) || !isString(s.openedAt, 40) || !isString(s.sessionKey, 200)) {
    throw new GatewayError('spam_suspected', 'The spam check stopped this inquiry.');
  }
  return { honeypot: s.honeypot as string, openedAt: s.openedAt as string, sessionKey: s.sessionKey as string };
}

export async function runSubmitInquiry(request: InquiryRequestInput, rawSignals: unknown): Promise<InquiryReceipt> {
  const signals = checkSignals(rawSignals);
  const service = serviceClient();
  const key = await senderKey();
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  const [base, attempts] = await Promise.all([
    loadFarmSnapshot(service, NOBODY),
    service.from('inquiry_attempts').select('at').eq('key_hash', key).gte('at', dayAgo),
  ]);
  if (attempts.error) throw new GatewayError('not_configured', 'Musoko could not check that inquiry. Try again.');
  const target = (request as { farmerProfileId?: unknown } | null)?.farmerProfileId;
  const withOptions = typeof target === 'string' && target.length <= 100 ? await withFarmOptions(service, base.db, target) : base.db;
  // The farm's own contact, so the farmer can be told by text or email. Never written back from here.
  const farmerContacts = typeof target === 'string' && target.length <= 100 ? await load(service, 'farmer_private_contacts', { eq: ['farmer_profile_id', target] }) : [];
  const snapshot: FarmSnapshot = { ...base, db: { ...withOptions, farmer_private_contacts: farmerContacts, inquiries: [], inquiry_outcomes: [] } };
  // The rules count attempts by the key in the signals; on the server that key is the hashed address.
  const runtime = snapshotRuntime(snapshot, now, (attempts.data ?? []).map((a) => ({ key, at: a.at as string })));
  const notices = heldNotifications();
  const rules = createDemoInquiries(runtime, notices);
  const receipt = await rules.submitInquiry(request, { ...signals, sessionKey: key });

  const after = runtime.latest();
  const [inquiry] = after.inquiries;
  if (after.inquiries.length !== 1 || after.inquiry_buyer_contacts.length !== 1 || after.inbox_messages.length > 1 || !inquiry) {
    throw new GatewayError('forbidden', 'Sending an inquiry stores one inquiry.');
  }
  await applyWrites(service, plannedWrites(snapshot, after, inquiry.farmerProfileId, { allowAccount: false, tables: SUBMIT_TABLES }));
  // Count it, and let old counts go.
  await service.from('inquiry_attempts').insert({ key_hash: key, at: now.toISOString() });
  await service.from('inquiry_attempts').delete().lt('at', dayAgo);
  // Stored: now the farmer and the buyer can be told.
  await notices.flush();
  return receipt;
}

export async function runBuyerInquiry(token: unknown): Promise<BuyerInquiryView | null> {
  if (typeof token !== 'string' || token.length < 16 || token.length > 200) return null;
  const service = serviceClient();
  const [base, found] = await Promise.all([loadFarmSnapshot(service, NOBODY), load(service, 'inquiries', { eq: ['status_token', token] })]);
  const inquiry = found[0];
  if (!inquiry) return null;
  // The farm's contact is read so a confirmed "Contact me" can show the phone; the view leaves it out otherwise.
  const contact = await load(service, 'farmer_private_contacts', { eq: ['farmer_profile_id', inquiry.farmerProfileId] });
  const withOptions = await withFarmOptions(service, base.db, inquiry.farmerProfileId);
  const db = await withInquiries(service, { ...withOptions, farmer_private_contacts: contact }, [inquiry]);
  const runtime = snapshotRuntime({ ...base, db }, new Date());
  return createDemoInquiries(runtime, readsOnly).getBuyerInquiry(token);
}

export async function runSignedInInquiryMethod(method: SignedInInquiryMethod, args: unknown[]): Promise<unknown> {
  if (!SIGNED_IN_INQUIRY_METHODS.includes(method)) throw new GatewayError('forbidden', 'That is not an inquiry action.');
  const service = serviceClient();
  const actor = await verifiedActor(service);

  if (actor.role === 'administrator' && method === 'listInquiriesForActor') {
    const base = await loadFarmSnapshot(service, actor.userId, 'admin');
    const all = await load(service, 'inquiries');
    const db = await withInquiries(service, base.db, all);
    const rules = createDemoInquiries(snapshotRuntime({ ...base, db }, new Date()), readsOnly);
    return rules.listInquiriesForActor({ userId: actor.userId, role: 'administrator', farmerProfileId: actor.farmerProfileId });
  }
  if (actor.role !== 'farmer') throw new GatewayError('forbidden', 'Only the farmer an inquiry was sent to can do this.');

  const base = await loadFarmSnapshot(service, actor.userId, 'farm');
  if (!base.farmId) throw new GatewayError('forbidden', 'There is no farm on this account.');
  const db = await withInquiries(service, base.db, base.db.inquiries);
  const snapshot: FarmSnapshot = { ...base, db };
  const runtime = snapshotRuntime(snapshot, new Date());
  const notices = heldNotifications();
  const rules = createDemoInquiries(runtime, notices);
  const self: Actor = { userId: actor.userId, role: 'farmer', farmerProfileId: base.farmId };

  const call = rules[method] as (actor: Actor, ...rest: unknown[]) => Promise<unknown>;
  const result = await call(self, ...args);
  const after = runtime.latest();
  if (after !== snapshot.db) {
    await applyWrites(service, plannedWrites(snapshot, after, base.farmId, { allowAccount: false, tables: FARMER_INQUIRY_TABLES }));
  }
  // A reply is stored: the buyer hears by the way they chose.
  await notices.flush();
  return result;
}
