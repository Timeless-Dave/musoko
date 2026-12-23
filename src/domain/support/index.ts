import { z } from 'zod';
import type {
  InboxMessage,
  SupportTicket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '../types';

/**
 * Reports and help requests. A signed-in person opens a ticket; Musoko's team
 * answers and moves it along; every answer and status change lands in the
 * person's inbox. Messages are codes; the words live in src/content/copy.ts.
 */

export const TICKET_CATEGORIES = ['listing', 'farmer', 'buyer', 'inquiry', 'account', 'website', 'other'] as const satisfies readonly TicketCategory[];
export const TICKET_STATUSES = ['open', 'in_progress', 'waiting_on_you', 'resolved', 'closed'] as const satisfies readonly TicketStatus[];
export const TICKET_PRIORITIES = ['normal', 'urgent'] as const satisfies readonly TicketPriority[];
export const SUBJECT_KINDS = ['farm', 'product', 'market', 'pickup_location'] as const;
export const TICKET_LIMITS = { titleMin: 3, titleMax: 120, bodyMin: 10, bodyMax: 4000, excerpt: 140 } as const;

export type SupportErrorCode =
  | 'title_too_short'
  | 'title_too_long'
  | 'body_too_short'
  | 'body_too_long'
  | 'category_required'
  | 'ticket_closed'
  | 'nothing_to_send';

const subjectSchema = z.object({
  kind: z.enum(SUBJECT_KINDS),
  id: z.string().min(1),
  label: z.string().trim().min(1).max(160),
});

export const newTicketSchema = z.object({
  category: z.enum(TICKET_CATEGORIES, 'category_required'),
  title: z.string().trim().min(TICKET_LIMITS.titleMin, 'title_too_short').max(TICKET_LIMITS.titleMax, 'title_too_long'),
  body: z.string().trim().min(TICKET_LIMITS.bodyMin, 'body_too_short').max(TICKET_LIMITS.bodyMax, 'body_too_long'),
  about: subjectSchema.nullable(),
});
export type NewTicketInput = z.input<typeof newTicketSchema>;

export const ticketReplySchema = z.object({
  body: z.string().trim().min(1, 'body_too_short').max(TICKET_LIMITS.bodyMax, 'body_too_long'),
});
export type TicketReplyInput = z.input<typeof ticketReplySchema>;

/** What an administrator sends: a reply, a new status, a new priority, or any of them together. */
export const ticketResponseSchema = z
  .object({
    body: z.string().trim().max(TICKET_LIMITS.bodyMax, 'body_too_long'),
    status: z.enum(TICKET_STATUSES),
    priority: z.enum(TICKET_PRIORITIES),
  });
export type TicketResponseInput = z.input<typeof ticketResponseSchema>;

/** Short reference a person can quote on the phone. Sequential, starting at MSK-1001. */
export function ticketReference(existingCount: number): string {
  return `MSK-${1001 + existingCount}`;
}

export function isTicketActive(status: TicketStatus): boolean {
  return status !== 'resolved' && status !== 'closed';
}

/** A reporter may write on anything but a closed ticket. */
export function canReporterReply(status: TicketStatus): boolean {
  return status !== 'closed';
}

/**
 * The status after the reporter writes. Writing back on a ticket that was
 * waiting on them, or that was marked resolved, puts it back in the team's queue.
 */
export function statusAfterReporterReply(status: TicketStatus): TicketStatus {
  if (status === 'waiting_on_you' || status === 'resolved') return 'open';
  return status;
}

/** When the ticket was resolved, kept as long as it stays resolved or closed. */
export function resolvedAtAfter(ticket: SupportTicket, next: TicketStatus, now: string): string | null {
  if (!isTicketActive(next)) return ticket.resolvedAt ?? now;
  return null;
}

const STATUS_ORDER: Record<TicketStatus, number> = { open: 0, in_progress: 1, waiting_on_you: 2, resolved: 3, closed: 4 };

/**
 * The team's queue: urgent first, then what needs the team (open, in progress),
 * then what waits on the reporter, then finished. Inside each, oldest change first,
 * so nothing sits at the bottom forever.
 */
export function sortForTeam(tickets: readonly SupportTicket[]): SupportTicket[] {
  return [...tickets].sort((a, b) => {
    const activeA = isTicketActive(a.status) ? 0 : 1;
    const activeB = isTicketActive(b.status) ? 0 : 1;
    if (activeA !== activeB) return activeA - activeB;
    if (activeA === 0 && a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
    if (a.status !== b.status) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    return activeA === 0 ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt);
  });
}

/** The reporter's own list: what is still moving first, newest change first. */
export function sortForReporter(tickets: readonly SupportTicket[]): SupportTicket[] {
  return [...tickets].sort((a, b) => {
    const activeA = isTicketActive(a.status) ? 0 : 1;
    const activeB = isTicketActive(b.status) ? 0 : 1;
    if (activeA !== activeB) return activeA - activeB;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/** Tickets the team still has to act on. */
export function needsTeam(tickets: readonly SupportTicket[]): SupportTicket[] {
  return tickets.filter((t) => t.status === 'open' || t.status === 'in_progress');
}

export function unreadCount(messages: readonly InboxMessage[]): number {
  return messages.filter((m) => m.readAt === null).length;
}

/** The first words of a message for an inbox line, cut at a word. */
export function excerptOf(body: string, max: number = TICKET_LIMITS.excerpt): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
