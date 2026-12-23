import {
  ACCOUNT_LIMITS,
  accountStatusSchema,
  applyOnboarding,
  BUSINESS_KINDS,
  newAccountProfile,
  onboardingSchema,
  roleForAccountType,
} from '@/domain/accounts';
import { unpublishProfile } from '@/domain/consent';
import { parseWith } from '@/domain/farmer';
import {
  canReporterReply,
  excerptOf,
  newTicketSchema,
  resolvedAtAfter,
  sortForReporter,
  sortForTeam,
  statusAfterReporterReply,
  ticketReference,
  ticketReplySchema,
  ticketResponseSchema,
} from '@/domain/support';
import {
  asId,
  type AccountProfile,
  type CommunityId,
  type Database,
  type InboxKind,
  type InboxMessage,
  type InboxMessageId,
  type InstitutionKind,
  type SupportTicket,
  type TicketId,
  type TicketMessage,
  type TicketMessageId,
  type TicketStatus,
  type UserId,
} from '@/domain/types';
import { newId } from '@/lib/ids';
import type { Actor } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import type { AdminPersonRow, AdminTicketRow, OwnAccount, SupportGateway, TicketThread } from '../../ports/support';
import { invalid, requireAdmin } from './access';
import { roleOf } from './auth';
import type { DemoRuntime } from './store';

const copyOf = <T>(value: T): T => structuredClone(value);
const TEAM_NAME = 'Musoko';

function must<T>(parsed: { ok: true; value: T } | { ok: false; fields: Record<string, string> }, message: string): T {
  if (!parsed.ok) throw invalid(message, parsed.fields);
  return parsed.value;
}

/** The actor is a real, active account holding the role it claims. Every own-account method starts here. */
function requireMember(db: Database, actor: Actor): void {
  const role = roleOf(db, actor.userId);
  if (!role || role !== actor.role) throw new GatewayError('forbidden', 'Sign in to do this.');
  const account = db.account_profiles.find((a) => a.userId === actor.userId);
  if (account && account.status !== 'active') throw new GatewayError('forbidden', 'This account is not active.');
}

function accountOf(db: Database, userId: UserId, now: string): AccountProfile {
  return db.account_profiles.find((a) => a.userId === userId) ?? newAccountProfile(userId, now);
}

function withAccount(db: Database, profile: AccountProfile): Database {
  const exists = db.account_profiles.some((a) => a.userId === profile.userId);
  return {
    ...db,
    account_profiles: exists
      ? db.account_profiles.map((a) => (a.userId === profile.userId ? profile : a))
      : [...db.account_profiles, profile],
  };
}

function ownAccount(db: Database, userId: UserId, now: string): OwnAccount {
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new GatewayError('not_found', 'That account does not exist.');
  const profile = accountOf(db, userId, now);
  const town = profile.communityId ? (db.communities.find((c) => c.id === profile.communityId)?.name ?? null) : null;
  return copyOf({
    displayName: user.displayName,
    email: db.user_credentials.find((c) => c.userId === userId)?.email ?? '',
    profile,
    town,
  });
}

function inboxLine(
  userId: UserId,
  kind: InboxKind,
  now: string,
  ticket: SupportTicket | null,
  extra: Partial<Pick<InboxMessage, 'status' | 'excerpt'>> = {},
): InboxMessage {
  return {
    id: asId<InboxMessageId>(newId('inbox')),
    userId,
    kind,
    ticketId: ticket?.id ?? null,
    ticketReference: ticket?.reference ?? null,
    ticketTitle: ticket?.title ?? null,
    status: extra.status ?? null,
    excerpt: extra.excerpt ?? null,
    createdAt: now,
    readAt: null,
  };
}

function message(ticketId: TicketId, authorId: UserId, from: TicketMessage['from'], body: string, statusChange: TicketStatus | null, now: string): TicketMessage {
  return { id: asId<TicketMessageId>(newId('tmsg')), ticketId, authorId, from, body, statusChange, createdAt: now };
}

/** The conversation. A reporter reads "Musoko" for every team message; an administrator reads the name. */
function threadOf(db: Database, ticket: SupportTicket, forTeam: boolean): TicketThread {
  const reporter = db.users.find((u) => u.id === ticket.userId)?.displayName ?? '';
  return copyOf({
    ticket,
    messages: db.ticket_messages
      .filter((m) => m.ticketId === ticket.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => ({
        ...m,
        authorName:
          m.from === 'reporter'
            ? reporter
            : forTeam
              ? `${TEAM_NAME} · ${db.users.find((u) => u.id === m.authorId)?.displayName ?? ''}`
              : TEAM_NAME,
      })),
  });
}

function reporterOf(db: Database, userId: UserId): AdminTicketRow['reporter'] {
  const account = db.account_profiles.find((a) => a.userId === userId);
  return {
    userId,
    displayName: db.users.find((u) => u.id === userId)?.displayName ?? '',
    email: db.user_credentials.find((c) => c.userId === userId)?.email ?? '',
    accountType: account?.accountType ?? null,
    organizationName: account?.organizationName ?? null,
  };
}

function personRow(db: Database, userId: UserId): AdminPersonRow {
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new GatewayError('not_found', 'That person does not exist.');
  const account = db.account_profiles.find((a) => a.userId === userId);
  const credential = db.user_credentials.find((c) => c.userId === userId);
  const role = roleOf(db, userId) ?? 'buyer';
  return {
    userId,
    displayName: user.displayName,
    email: credential?.email ?? null,
    role,
    accountType: account?.accountType ?? (role === 'administrator' ? 'administrator' : null),
    organizationName: account?.organizationName ?? null,
    businessKind: account?.businessKind ?? null,
    status: account?.status ?? 'active',
    statusReason: account?.statusReason ?? null,
    farmName: db.farmer_profiles.find((f) => f.userId === userId)?.farmName ?? null,
    ticketCount: db.support_tickets.filter((t) => t.userId === userId).length,
    createdAt: user.createdAt,
    lastSignInAt: credential?.lastSignInAt ?? null,
  };
}

export function createDemoSupport(runtime: DemoRuntime): SupportGateway {
  const now = () => runtime.clock.now().toISOString();

  async function read(actor: Actor) {
    await runtime.ready();
    const { db } = runtime.read();
    requireMember(db, actor);
    return db;
  }
  async function readAsAdmin(actor: Actor) {
    await runtime.ready();
    const { db } = runtime.read();
    requireAdmin(db, actor);
    return db;
  }
  /** Re-checks the actor on the latest state inside the commit, then applies the change. */
  async function change(actor: Actor, admin: boolean, apply: (db: Database) => Database): Promise<Database> {
    await runtime.ready();
    await runtime.commit((state) => {
      if (admin) requireAdmin(state.db, actor);
      else requireMember(state.db, actor);
      return { ...state, db: apply(state.db) };
    });
    return runtime.read().db;
  }
  function ownTicket(db: Database, actor: Actor, ticketId: TicketId): SupportTicket {
    const ticket = db.support_tickets.find((t) => t.id === ticketId);
    // Someone else's ticket answers the same as a missing one.
    if (!ticket || ticket.userId !== actor.userId) throw new GatewayError('not_found', 'That report does not exist.');
    return ticket;
  }

  return {
    // ---------------------------------------------------------------- own account
    async getOwnAccount(actor) {
      return ownAccount(await read(actor), actor.userId, now());
    },

    async completeOnboarding(actor, input) {
      const values = must(parseWith(onboardingSchema, input), 'Choose how you will use Musoko.');
      const at = now();
      const db = await change(actor, false, (db) => {
        if (values.communityId && !db.communities.some((c) => c.id === values.communityId)) {
          throw invalid('That town is not on Musoko.', { communityId: 'town_required' });
        }
        const hasFarm = db.farmer_profiles.some((f) => f.userId === actor.userId);
        if (hasFarm && values.accountType !== 'farmer') {
          throw invalid('This account has a farm on Musoko.', { accountType: 'farm_exists' });
        }
        const role = roleOf(db, actor.userId);
        const next = applyOnboarding(accountOf(db, actor.userId, at), values, at);
        // An administrator keeps their role whatever they choose here.
        const user_roles =
          role === 'administrator'
            ? db.user_roles
            : [...db.user_roles.filter((r) => r.userId !== actor.userId), { userId: actor.userId, role: roleForAccountType(values.accountType) }];
        return withAccount({ ...db, user_roles }, next);
      });
      return ownAccount(db, actor.userId, at);
    },

    async updateOwnAccount(actor, input) {
      const at = now();
      const name = input.displayName.trim();
      const fields: Record<string, string> = {};
      if (!name) fields.displayName = 'name_required';
      else if (name.length > ACCOUNT_LIMITS.nameMax) fields.displayName = 'name_too_long';
      const db = await change(actor, false, (db) => {
        const current = accountOf(db, actor.userId, at);
        const business = current.accountType === 'business';
        const organizationName = input.organizationName?.trim() || null;
        const kind = input.businessKind;
        if (business && !organizationName) fields.organizationName = 'organization_required';
        if (organizationName && organizationName.length > ACCOUNT_LIMITS.organizationMax) fields.organizationName = 'organization_too_long';
        if (business && (!kind || !(BUSINESS_KINDS as readonly InstitutionKind[]).includes(kind))) fields.businessKind = 'kind_required';
        if (input.communityId && !db.communities.some((c) => c.id === input.communityId)) fields.communityId = 'town_required';
        if (Object.keys(fields).length > 0) throw invalid('Check the highlighted fields.', fields);
        return withAccount(
          { ...db, users: db.users.map((u) => (u.id === actor.userId ? { ...u, displayName: name } : u)) },
          {
            ...current,
            organizationName: business ? organizationName : null,
            businessKind: business ? kind : null,
            communityId: (input.communityId as CommunityId | null) || null,
          },
        );
      });
      return ownAccount(db, actor.userId, at);
    },

    // ---------------------------------------------------------------- own tickets
    async createTicket(actor, input) {
      const values = must(parseWith(newTicketSchema, input), 'The report is not complete.');
      const at = now();
      const id = asId<TicketId>(newId('ticket'));
      const db = await change(actor, false, (db) => {
        const ticket: SupportTicket = {
          id,
          reference: ticketReference(db.support_tickets.length),
          userId: actor.userId,
          category: values.category,
          title: values.title,
          status: 'open',
          priority: 'normal',
          about: values.about,
          createdAt: at,
          updatedAt: at,
          resolvedAt: null,
        };
        return {
          ...db,
          support_tickets: [...db.support_tickets, ticket],
          ticket_messages: [...db.ticket_messages, message(id, actor.userId, 'reporter', values.body, null, at)],
          inbox_messages: [...db.inbox_messages, inboxLine(actor.userId, 'ticket_received', at, ticket, { status: 'open' })],
        };
      });
      return copyOf(db.support_tickets.find((t) => t.id === id)!);
    },

    async listOwnTickets(actor) {
      const db = await read(actor);
      return copyOf(sortForReporter(db.support_tickets.filter((t) => t.userId === actor.userId)));
    },

    async getOwnTicket(actor, ticketId) {
      const db = await read(actor);
      return threadOf(db, ownTicket(db, actor, ticketId), false);
    },

    async replyToOwnTicket(actor, ticketId, input) {
      const values = must(parseWith(ticketReplySchema, input), 'Write a few words first.');
      const at = now();
      const db = await change(actor, false, (db) => {
        const ticket = ownTicket(db, actor, ticketId);
        if (!canReporterReply(ticket.status)) throw invalid('This report is closed.', { body: 'ticket_closed' });
        const status = statusAfterReporterReply(ticket.status);
        const next: SupportTicket = { ...ticket, status, updatedAt: at, resolvedAt: resolvedAtAfter(ticket, status, at) };
        return {
          ...db,
          support_tickets: db.support_tickets.map((t) => (t.id === ticketId ? next : t)),
          ticket_messages: [...db.ticket_messages, message(ticketId, actor.userId, 'reporter', values.body, status !== ticket.status ? status : null, at)],
        };
      });
      return threadOf(db, db.support_tickets.find((t) => t.id === ticketId)!, false);
    },

    // ---------------------------------------------------------------- inbox
    async listInbox(actor) {
      const db = await read(actor);
      return copyOf(db.inbox_messages.filter((m) => m.userId === actor.userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },

    async markInboxRead(actor, ids) {
      const at = now();
      const wanted = ids === 'all' ? null : new Set<string>(ids);
      await change(actor, false, (db) => ({
        ...db,
        inbox_messages: db.inbox_messages.map((m) =>
          m.userId === actor.userId && m.readAt === null && (wanted === null || wanted.has(m.id)) ? { ...m, readAt: at } : m,
        ),
      }));
    },

    // ---------------------------------------------------------------- administrators
    async listTicketsForAdmin(actor) {
      const db = await readAsAdmin(actor);
      return copyOf(
        sortForTeam(db.support_tickets).map((ticket) => ({
          ticket,
          reporter: reporterOf(db, ticket.userId),
          messageCount: db.ticket_messages.filter((m) => m.ticketId === ticket.id).length,
        })),
      );
    },

    async getTicketForAdmin(actor, ticketId) {
      const db = await readAsAdmin(actor);
      const ticket = db.support_tickets.find((t) => t.id === ticketId);
      if (!ticket) throw new GatewayError('not_found', 'That report does not exist.');
      return { ...threadOf(db, ticket, true), reporter: copyOf(reporterOf(db, ticket.userId)) };
    },

    async respondToTicket(actor, ticketId, input) {
      await readAsAdmin(actor);
      const values = must(parseWith(ticketResponseSchema, input), 'The reply is not complete.');
      const at = now();
      const db = await change(actor, true, (db) => {
        const ticket = db.support_tickets.find((t) => t.id === ticketId);
        if (!ticket) throw new GatewayError('not_found', 'That report does not exist.');
        const statusChanged = values.status !== ticket.status;
        const priorityChanged = values.priority !== ticket.priority;
        if (!values.body && !statusChanged && !priorityChanged) {
          throw invalid('Write a reply or change the status.', { body: 'nothing_to_send' });
        }
        const next: SupportTicket = {
          ...ticket,
          status: values.status,
          priority: values.priority,
          updatedAt: at,
          resolvedAt: resolvedAtAfter(ticket, values.status, at),
        };
        const messages =
          values.body || statusChanged
            ? [...db.ticket_messages, message(ticketId, actor.userId, 'musoko', values.body, statusChanged ? values.status : null, at)]
            : db.ticket_messages;
        // The reporter hears about a reply or a new status. A priority change is the team's own business.
        const inbox = values.body
          ? [...db.inbox_messages, inboxLine(ticket.userId, 'ticket_reply', at, next, { status: values.status, excerpt: excerptOf(values.body) })]
          : statusChanged
            ? [...db.inbox_messages, inboxLine(ticket.userId, 'ticket_status', at, next, { status: values.status })]
            : db.inbox_messages;
        return {
          ...db,
          support_tickets: db.support_tickets.map((t) => (t.id === ticketId ? next : t)),
          ticket_messages: messages,
          inbox_messages: inbox,
        };
      });
      return threadOf(db, db.support_tickets.find((t) => t.id === ticketId)!, true);
    },

    async listPeopleForAdmin(actor) {
      const db = await readAsAdmin(actor);
      return copyOf(
        db.users
          .map((u) => personRow(db, u.id))
          .sort((a, b) => {
            const off = (s: string) => (s === 'active' ? 1 : 0);
            return off(a.status) - off(b.status) || b.createdAt.localeCompare(a.createdAt);
          }),
      );
    },

    async setAccountStatus(actor, userId, input) {
      // The role is checked before anything else, so a non-administrator learns nothing from the answer.
      await readAsAdmin(actor);
      const values = must(parseWith(accountStatusSchema, input), 'Say why, so the person knows.');
      if (userId === actor.userId) throw invalid('You cannot change your own account here.', { status: 'own_account' });
      const at = now();
      const db = await change(actor, true, (db) => {
        if (!db.users.some((u) => u.id === userId)) throw new GatewayError('not_found', 'That person does not exist.');
        const current = accountOf(db, userId, at);
        const next: AccountProfile = {
          ...current,
          status: values.status,
          statusReason: values.status === 'active' ? null : values.reason,
          statusChangedAt: at,
        };
        // A suspended or removed farmer's profile comes off the site, and stays off until it is listed again.
        const farms =
          values.status === 'active'
            ? db.farmer_profiles
            : db.farmer_profiles.map((f) => (f.userId === userId ? unpublishProfile(f, runtime.clock.now()) : f));
        const inbox =
          current.status !== values.status
            ? [...db.inbox_messages, inboxLine(userId, 'account_status', at, null, { status: values.status, excerpt: next.statusReason })]
            : db.inbox_messages;
        return withAccount({ ...db, farmer_profiles: farms, inbox_messages: inbox }, next);
      });
      return copyOf(personRow(db, userId));
    },
  };
}
