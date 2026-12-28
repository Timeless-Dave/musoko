import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, UserCredential, UserId } from '@/domain/types';
import { createDemoSupport } from '../../demo/support';
import type { Actor } from '../../../ports/auth';
import { GatewayError } from '../../../ports/errors';
import type { SupportGateway } from '../../../ports/support';
import { serviceClient, verifiedActor } from './clients';
import { applyWrites, load, loadFarmSnapshot, plannedWrites } from './farm-store';
import { snapshotRuntime } from './farmer-runner';
import type { MappedTable } from './tables';

/** The support desk and the people list, run on the server for administrators only. */
export const SUPPORT_ADMIN_METHODS = [
  'listTicketsForAdmin',
  'getTicketForAdmin',
  'respondToTicket',
  'listPeopleForAdmin',
  'setAccountStatus',
] as const satisfies readonly (keyof SupportGateway)[];
export type SupportAdminMethod = (typeof SUPPORT_ADMIN_METHODS)[number];

const WRITES: Partial<Record<SupportAdminMethod, readonly MappedTable[]>> = {
  respondToTicket: ['support_tickets', 'ticket_messages', 'inbox_messages'],
  // A paused or closed farmer's profile comes off the site in the same change.
  setAccountStatus: ['account_profiles', 'farmer_profiles', 'inbox_messages'],
};

/** Email and last sign-in come from Supabase Auth; read here, never written. */
async function credentials(service: SupabaseClient): Promise<UserCredential[]> {
  const rows: UserCredential[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new GatewayError('not_configured', 'Musoko could not read the accounts. Try again.');
    for (const u of data.users) rows.push({ userId: u.id as UserId, email: u.email ?? '', passwordHash: '', salt: '', lastSignInAt: u.last_sign_in_at ?? null });
    if (data.users.length < 1000) break;
  }
  return rows;
}

export async function runSupportAdminMethod(method: SupportAdminMethod, args: unknown[]): Promise<unknown> {
  if (!SUPPORT_ADMIN_METHODS.includes(method)) throw new GatewayError('forbidden', 'That is not a support action.');
  const service = serviceClient();
  const actor = await verifiedActor(service);
  if (actor.role !== 'administrator') throw new GatewayError('forbidden', 'Only an administrator can do this.');

  const base = await loadFarmSnapshot(service, actor.userId, 'admin');
  const [roles, accounts, tickets, messages, creds] = await Promise.all([
    load(service, 'user_roles'),
    load(service, 'account_profiles'),
    load(service, 'support_tickets'),
    load(service, 'ticket_messages'),
    credentials(service),
  ]);
  const db: Database = {
    ...base.db,
    user_roles: roles,
    account_profiles: accounts,
    support_tickets: tickets,
    ticket_messages: messages,
    user_credentials: creds,
  };
  const snapshot = { ...base, db };
  const runtime = snapshotRuntime(snapshot, new Date());
  const rules = createDemoSupport(runtime);
  const self: Actor = { userId: actor.userId, role: 'administrator', farmerProfileId: actor.farmerProfileId };

  const call = rules[method] as (actor: Actor, ...rest: unknown[]) => Promise<unknown>;
  const result = await call(self, ...args);
  const after = runtime.latest();
  if (after === snapshot.db) return result;
  const tables = WRITES[method];
  if (!tables) throw new GatewayError('forbidden', 'Reading cannot change anything.');
  await applyWrites(service, plannedWrites(snapshot, after, null, { allowAccount: true, tables, service: true }));

  if (method === 'setAccountStatus') {
    // A paused or closed account is also refused by Auth, so a session it already holds stops working.
    const userId = args[0] as string;
    const status = after.account_profiles.find((a) => a.userId === userId)?.status;
    const { error } = await service.auth.admin.updateUserById(userId, { ban_duration: status === 'active' ? 'none' : '876000h' });
    if (error) throw new GatewayError('not_configured', 'The account was changed, but Musoko could not sign it out. Try again.');
  }
  return result;
}
