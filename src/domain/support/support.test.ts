import { describe, expect, it } from 'vitest';
import { asId, type InboxMessage, type SupportTicket, type TicketId, type UserId } from '../types';
import {
  canReporterReply,
  excerptOf,
  needsTeam,
  newTicketSchema,
  resolvedAtAfter,
  sortForReporter,
  sortForTeam,
  statusAfterReporterReply,
  ticketReference,
  unreadCount,
} from './index';

const ticket = (id: string, over: Partial<SupportTicket> = {}): SupportTicket => ({
  id: asId<TicketId>(id),
  reference: 'MSK-1001',
  userId: asId<UserId>('u1'),
  category: 'listing',
  title: 'Wrong price',
  status: 'open',
  priority: 'normal',
  about: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  resolvedAt: null,
  ...over,
});

describe('new ticket', () => {
  it('needs a category, a short title and a few words', () => {
    const result = newTicketSchema.safeParse({ category: 'listing', title: 'No', body: 'Too short', about: null });
    expect(result.success).toBe(false);
    expect(result.error!.issues.map((i) => i.message).sort()).toEqual(['body_too_short', 'title_too_short']);
  });
  it('takes what the report is about', () => {
    const parsed = newTicketSchema.parse({
      category: 'listing',
      title: 'Price looks wrong',
      body: 'The listing says $1 for a bushel.',
      about: { kind: 'product', id: 'prod-001', label: 'Okra' },
    });
    expect(parsed.about).toEqual({ kind: 'product', id: 'prod-001', label: 'Okra' });
  });
  it('numbers references from MSK-1001', () => {
    expect(ticketReference(0)).toBe('MSK-1001');
    expect(ticketReference(41)).toBe('MSK-1042');
  });
});

describe('lifecycle', () => {
  it('puts a ticket back in the queue when the reporter writes', () => {
    expect(statusAfterReporterReply('waiting_on_you')).toBe('open');
    expect(statusAfterReporterReply('resolved')).toBe('open');
    expect(statusAfterReporterReply('in_progress')).toBe('in_progress');
  });
  it('lets the reporter write on anything but a closed ticket', () => {
    expect(canReporterReply('resolved')).toBe(true);
    expect(canReporterReply('closed')).toBe(false);
  });
  it('keeps the first resolved day and clears it on reopening', () => {
    const resolved = ticket('t', { status: 'resolved', resolvedAt: '2026-12-02T00:00:00.000Z' });
    expect(resolvedAtAfter(resolved, 'closed', '2026-12-05T00:00:00.000Z')).toBe('2026-12-02T00:00:00.000Z');
    expect(resolvedAtAfter(ticket('t'), 'resolved', '2026-12-05T00:00:00.000Z')).toBe('2026-12-05T00:00:00.000Z');
    expect(resolvedAtAfter(resolved, 'open', '2026-12-05T00:00:00.000Z')).toBeNull();
  });
});

describe('queues', () => {
  const list = [
    ticket('done', { status: 'resolved', updatedAt: '2026-12-09T00:00:00.000Z' }),
    ticket('waiting', { status: 'waiting_on_you', updatedAt: '2026-12-01T00:00:00.000Z' }),
    ticket('new', { status: 'open', updatedAt: '2026-12-08T00:00:00.000Z' }),
    ticket('old', { status: 'open', updatedAt: '2026-12-02T00:00:00.000Z' }),
    ticket('urgent', { status: 'in_progress', priority: 'urgent', updatedAt: '2026-12-09T00:00:00.000Z' }),
  ];
  it('orders the team queue: urgent, then waiting on the team oldest first, then waiting on the reporter, then finished', () => {
    expect(sortForTeam(list).map((t) => t.id)).toEqual(['urgent', 'old', 'new', 'waiting', 'done']);
  });
  it('orders the reporter list: still moving first, newest first', () => {
    expect(sortForReporter(list).map((t) => t.id)).toEqual(['urgent', 'new', 'old', 'waiting', 'done']);
  });
  it('counts what needs the team', () => {
    expect(needsTeam(list).map((t) => t.id)).toEqual(['new', 'old', 'urgent']);
  });
});

describe('inbox', () => {
  it('counts unread lines', () => {
    const line = (readAt: string | null) => ({ readAt }) as InboxMessage;
    expect(unreadCount([line(null), line('2026-12-01T00:00:00.000Z'), line(null)])).toBe(2);
  });
  it('cuts a long reply at a word', () => {
    const text = 'Thanks for telling us. We spoke with the farmer and the price on the listing has been corrected today.';
    const cut = excerptOf(text, 40);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(41);
    expect(excerptOf('  short   reply ')).toBe('short reply');
  });
});
