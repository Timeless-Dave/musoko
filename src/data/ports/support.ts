import type { AccountStatusInput, OnboardingInput } from '@/domain/accounts';
import type { NewTicketInput, TicketReplyInput, TicketResponseInput } from '@/domain/support';
import type {
  AccountProfile,
  AccountStatus,
  AccountType,
  InboxMessage,
  InboxMessageId,
  InstitutionKind,
  IsoDateTime,
  SupportTicket,
  TicketId,
  TicketMessage,
  UserId,
  UserRole,
} from '@/domain/types';
import type { Actor } from './auth';

/** A person's own account, as they see it on their settings page. */
export interface OwnAccount {
  displayName: string;
  email: string;
  profile: AccountProfile;
  town: string | null;
}

export interface AccountUpdateInput {
  displayName: string;
  businessKind: InstitutionKind | null;
  organizationName: string | null;
  communityId: string | null;
}

/** One ticket with its conversation. The reporter sees "Musoko" for every team message, never a name. */
export interface TicketThread {
  ticket: SupportTicket;
  messages: Array<TicketMessage & { authorName: string }>;
}

/** A ticket in the team's queue, with who reported it. */
export interface AdminTicketRow {
  ticket: SupportTicket;
  reporter: { userId: UserId; displayName: string; email: string; accountType: AccountType | null; organizationName: string | null };
  messageCount: number;
}

/** A person in the team's people list. Email is shown to administrators only. */
export interface AdminPersonRow {
  userId: UserId;
  displayName: string;
  email: string | null;
  role: UserRole;
  accountType: AccountType | null;
  organizationName: string | null;
  businessKind: InstitutionKind | null;
  status: AccountStatus;
  statusReason: string | null;
  farmName: string | null;
  ticketCount: number;
  createdAt: IsoDateTime;
  lastSignInAt: IsoDateTime | null;
}

/**
 * Accounts, reports and the inbox. Every method takes the acting user. A person
 * reads and writes only their own tickets and inbox; the administrator methods
 * are refused to anyone else with `forbidden`.
 *
 * Rejects with GatewayError: `forbidden`, `not_found`, `invalid` (fields in
 * `detail.fields`, as codes the form turns into words).
 */
export interface SupportGateway {
  // ----- own account -----
  getOwnAccount(actor: Actor): Promise<OwnAccount>;
  /** Saves the choice made at onboarding. Choosing "farmer" makes the account a farmer's. */
  completeOnboarding(actor: Actor, input: OnboardingInput): Promise<OwnAccount>;
  updateOwnAccount(actor: Actor, input: AccountUpdateInput): Promise<OwnAccount>;

  // ----- own tickets -----
  createTicket(actor: Actor, input: NewTicketInput): Promise<SupportTicket>;
  listOwnTickets(actor: Actor): Promise<SupportTicket[]>;
  getOwnTicket(actor: Actor, ticketId: TicketId): Promise<TicketThread>;
  /** Refused on a closed ticket. Writing on a resolved one reopens it. */
  replyToOwnTicket(actor: Actor, ticketId: TicketId, input: TicketReplyInput): Promise<TicketThread>;

  // ----- inbox -----
  listInbox(actor: Actor): Promise<InboxMessage[]>;
  /** Marks the given lines read, or every line when `ids` is 'all'. */
  markInboxRead(actor: Actor, ids: InboxMessageId[] | 'all'): Promise<void>;

  // ----- administrators -----
  listTicketsForAdmin(actor: Actor): Promise<AdminTicketRow[]>;
  getTicketForAdmin(actor: Actor, ticketId: TicketId): Promise<TicketThread & { reporter: AdminTicketRow['reporter'] }>;
  /** A reply, a status, a priority, or all three. The reporter gets an inbox line for each reply and status change. */
  respondToTicket(actor: Actor, ticketId: TicketId, input: TicketResponseInput): Promise<TicketThread>;
  listPeopleForAdmin(actor: Actor): Promise<AdminPersonRow[]>;
  /**
   * Suspends, removes or restores a person. A suspended or removed person is
   * signed out and cannot sign in; a farmer's profile comes off the site and
   * stays off until an administrator lists it again. An administrator cannot do this to themself.
   */
  setAccountStatus(actor: Actor, userId: UserId, input: AccountStatusInput): Promise<AdminPersonRow>;
}
