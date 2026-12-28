import type { SupabaseClient } from '@supabase/supabase-js';
import { ACCOUNT_LIMITS, BUSINESS_KINDS, onboardingSchema } from '@/domain/accounts';
import { parseWith } from '@/domain/farmer';
import { canReporterReply, newTicketSchema, sortForReporter, ticketReplySchema } from '@/domain/support';
import type {
  AccountProfile,
  InboxMessage,
  InstitutionKind,
  SupportTicket,
  TicketId,
  TicketMessage,
  UserId,
} from '@/domain/types';
import type { Actor } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import type { OwnAccount, SupportGateway, TicketThread } from '../../ports/support';
import { fromPg, must, supabase } from './client';

type Row = Record<string, unknown>;
const TEAM_NAME = 'Musoko';
const invalid = (message: string, fields: Record<string, string>) => new GatewayError('invalid', message, { fields });

/** A function's raised code, moved onto the field the form shows it beside. */
function onField(error: { code?: string; message: string }, field: string): GatewayError {
  const mapped = fromPg(error);
  if (mapped.code !== 'invalid') return mapped;
  return invalid('Check the form.', { [field]: error.message });
}

/** Every call acts as the signed-in person; the actor must be that person. */
async function asActor(actor: Actor): Promise<SupabaseClient> {
  const db = await supabase();
  const { data } = await db.auth.getUser();
  if (!data.user || data.user.id !== actor.userId) throw new GatewayError('forbidden', 'Sign in again.');
  return db;
}

const toProfile = (r: Row): AccountProfile => ({
  userId: r.user_id as UserId,
  accountType: (r.account_type ?? null) as AccountProfile['accountType'],
  businessKind: (r.business_kind ?? null) as AccountProfile['businessKind'],
  organizationName: (r.organization_name ?? null) as string | null,
  communityId: (r.community_id ?? null) as AccountProfile['communityId'],
  status: r.status as AccountProfile['status'],
  statusReason: (r.status_reason ?? null) as string | null,
  statusChangedAt: (r.status_changed_at ?? null) as string | null,
  onboardedAt: (r.onboarded_at ?? null) as string | null,
  createdAt: r.created_at as string,
});

const toTicket = (r: Row): SupportTicket => ({
  id: r.id as TicketId,
  reference: r.reference as string,
  userId: r.user_id as UserId,
  category: r.category as SupportTicket['category'],
  title: r.title as string,
  status: r.status as SupportTicket['status'],
  priority: r.priority as SupportTicket['priority'],
  about: r.about_kind
    ? { kind: r.about_kind as NonNullable<SupportTicket['about']>['kind'], id: r.about_id as string, label: (r.about_label ?? '') as string }
    : null,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
  resolvedAt: (r.resolved_at ?? null) as string | null,
});

const toInbox = (r: Row): InboxMessage => ({
  id: r.id as InboxMessage['id'],
  userId: r.user_id as UserId,
  kind: r.kind as InboxMessage['kind'],
  ticketId: (r.ticket_id ?? null) as InboxMessage['ticketId'],
  ticketReference: (r.ticket_reference ?? null) as string | null,
  ticketTitle: (r.ticket_title ?? null) as string | null,
  status: (r.status ?? null) as InboxMessage['status'],
  excerpt: (r.excerpt ?? null) as string | null,
  createdAt: r.created_at as string,
  readAt: (r.read_at ?? null) as string | null,
});

async function ownAccount(db: SupabaseClient, userId: UserId): Promise<OwnAccount> {
  const [user, auth, profile] = await Promise.all([
    db.from('users').select('display_name').eq('id', userId).single(),
    db.auth.getUser(),
    db.from('account_profiles').select('*, communities(name)').eq('user_id', userId).single(),
  ]);
  const p = must(profile, 'That account does not exist.') as Row;
  return {
    displayName: (must(user, 'That account does not exist.') as Row).display_name as string,
    email: auth.data.user?.email ?? '',
    profile: toProfile(p),
    town: ((p.communities as Row | null)?.name ?? null) as string | null,
  };
}

async function thread(db: SupabaseClient, actor: Actor, ticketId: TicketId): Promise<TicketThread> {
  const [ticket, messages, me] = await Promise.all([
    db.from('support_tickets').select('*').eq('id', ticketId).eq('user_id', actor.userId).maybeSingle(),
    db.from('ticket_messages').select('*').eq('ticket_id', ticketId).order('created_at'),
    db.from('users').select('display_name').eq('id', actor.userId).single(),
  ]);
  if (ticket.error) throw fromPg(ticket.error);
  if (!ticket.data) throw new GatewayError('not_found', 'That report was not found.');
  const reporter = ((me.data as Row | null)?.display_name ?? '') as string;
  return {
    ticket: toTicket(ticket.data as Row),
    messages: (must(messages) as Row[]).map((m) => ({
      id: m.id as TicketMessage['id'],
      ticketId: m.ticket_id as TicketId,
      authorId: m.author_id as UserId,
      from: m.from as TicketMessage['from'],
      body: m.body as string,
      statusChange: (m.status_change ?? null) as TicketMessage['statusChange'],
      createdAt: m.created_at as string,
      // The reporter sees "Musoko" for every team message, never a name.
      authorName: m.from === 'reporter' ? reporter : TEAM_NAME,
    })),
  };
}

/** An administrator's support method, run on the server. The screen's actor is not sent. */
const teamDesk =
  (method: import('./server/support-runner').SupportAdminMethod) =>
  async (_actor: unknown, ...args: unknown[]): Promise<never> => {
    const result = await (await import('./server/support-actions')).supportAdminAction(method, args);
    if (result.ok) return result.value as never;
    throw new GatewayError(result.error.code, result.error.message, result.error.detail);
  };

export function createLiveAccounts(): SupportGateway {
  return {
    async getOwnAccount(actor) {
      return ownAccount(await asActor(actor), actor.userId);
    },

    async completeOnboarding(actor, input) {
      const parsed = onboardingSchema.safeParse(input);
      if (!parsed.success) {
        const fields: Record<string, string> = {};
        for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
        throw invalid('Choose how you will use Musoko.', fields);
      }
      const v = parsed.data;
      const db = await asActor(actor);
      const { error } = await db.rpc('complete_onboarding', {
        p_account_type: v.accountType,
        p_business_kind: v.businessKind,
        p_organization_name: v.organizationName,
        p_community_id: v.communityId,
      });
      if (error) throw onField(error, error.message === 'town_required' ? 'communityId' : 'accountType');
      // The role may have changed, so the next session read picks it up.
      await db.auth.refreshSession();
      return ownAccount(db, actor.userId);
    },

    async updateOwnAccount(actor, input) {
      const db = await asActor(actor);
      const current = toProfile(must(await db.from('account_profiles').select('*').eq('user_id', actor.userId).single()) as Row);
      const name = input.displayName.trim();
      const business = current.accountType === 'business';
      const organizationName = input.organizationName?.trim() || null;
      const kind = input.businessKind;
      const fields: Record<string, string> = {};
      if (!name) fields.displayName = 'name_required';
      else if (name.length > ACCOUNT_LIMITS.nameMax) fields.displayName = 'name_too_long';
      if (business && !organizationName) fields.organizationName = 'organization_required';
      if (organizationName && organizationName.length > ACCOUNT_LIMITS.organizationMax) fields.organizationName = 'organization_too_long';
      if (business && (!kind || !(BUSINESS_KINDS as readonly InstitutionKind[]).includes(kind))) fields.businessKind = 'kind_required';
      if (Object.keys(fields).length > 0) throw invalid('Check the highlighted fields.', fields);

      const [user, profile] = await Promise.all([
        db.from('users').update({ display_name: name }).eq('id', actor.userId),
        db
          .from('account_profiles')
          .update({
            organization_name: business ? organizationName : null,
            business_kind: business ? kind : null,
            community_id: input.communityId || null,
          })
          .eq('user_id', actor.userId),
      ]);
      if (user.error) throw fromPg(user.error);
      if (profile.error) {
        // A town that does not exist fails the foreign key.
        if (profile.error.code === '23503') throw invalid('That town is not on Musoko.', { communityId: 'town_required' });
        throw fromPg(profile.error);
      }
      return ownAccount(db, actor.userId);
    },

    async createTicket(actor, input) {
      const values = parseWith(newTicketSchema, input);
      if (!values.ok) throw invalid('The report is not complete.', values.fields);
      const v = values.value;
      const db = await asActor(actor);
      const { data, error } = await db.rpc('create_own_ticket', {
        p_category: v.category,
        p_title: v.title,
        p_body: v.body,
        p_about_kind: v.about?.kind ?? null,
        p_about_id: v.about?.id ?? null,
        p_about_label: v.about?.label ?? null,
      });
      if (error) throw fromPg(error);
      return toTicket(must(await db.from('support_tickets').select('*').eq('id', data as string).single()) as Row);
    },

    async listOwnTickets(actor) {
      const db = await asActor(actor);
      const rows = must(await db.from('support_tickets').select('*').eq('user_id', actor.userId)) as Row[];
      return sortForReporter(rows.map(toTicket));
    },

    async getOwnTicket(actor, ticketId) {
      return thread(await asActor(actor), actor, ticketId);
    },

    async replyToOwnTicket(actor, ticketId, input) {
      const values = parseWith(ticketReplySchema, input);
      if (!values.ok) throw invalid('Write a few words first.', values.fields);
      const db = await asActor(actor);
      const current = await thread(db, actor, ticketId);
      if (!canReporterReply(current.ticket.status)) throw invalid('This report is closed.', { body: 'ticket_closed' });
      const { error } = await db.rpc('reply_to_own_ticket', { p_ticket_id: ticketId, p_body: values.value.body });
      if (error) {
        if (error.message === 'ticket_closed') throw invalid('This report is closed.', { body: 'ticket_closed' });
        throw fromPg(error, 'That report was not found.');
      }
      return thread(db, actor, ticketId);
    },

    async listInbox(actor) {
      const db = await asActor(actor);
      const rows = must(
        await db.from('inbox_messages').select('*').eq('user_id', actor.userId).order('created_at', { ascending: false }),
      ) as Row[];
      return rows.map(toInbox);
    },

    async markInboxRead(actor, ids) {
      const db = await asActor(actor);
      let query = db.from('inbox_messages').update({ read_at: new Date().toISOString() }).eq('user_id', actor.userId).is('read_at', null);
      if (ids !== 'all') {
        if (ids.length === 0) return;
        query = query.in('id', ids);
      }
      const { error } = await query;
      if (error) throw fromPg(error);
    },

    // The team's queue and people list run on the server, for administrators only.
    listTicketsForAdmin: teamDesk('listTicketsForAdmin'),
    getTicketForAdmin: teamDesk('getTicketForAdmin'),
    respondToTicket: teamDesk('respondToTicket'),
    listPeopleForAdmin: teamDesk('listPeopleForAdmin'),
    setAccountStatus: teamDesk('setAccountStatus'),
  };
}
