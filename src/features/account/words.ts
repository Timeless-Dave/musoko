import { copy } from '@/content/copy';
import type { AccountStatus, InboxMessage, TicketStatus } from '@/domain/types';

const STATUSES = copy.support.status;

/** What an inbox line says. The stored line holds facts; the words are written once, here and in copy. */
export function inboxWords(m: InboxMessage): { title: string; body: string | null } {
  const lines = copy.inbox.lines;
  const ref = m.ticketReference ?? '';
  switch (m.kind) {
    case 'welcome':
      return lines.welcome;
    case 'ticket_received':
      return lines.ticket_received(ref, m.ticketTitle ?? '');
    case 'ticket_reply':
      return { title: lines.ticket_reply(ref).title, body: m.excerpt };
    case 'ticket_status':
      return { title: lines.ticket_status(ref, STATUSES[m.status as TicketStatus] ?? '').title, body: m.ticketTitle ? `“${m.ticketTitle}”` : null };
    case 'inquiry_received':
      return lines.inquiry_received(m.excerpt);
    case 'inquiry_reminder':
      return lines.inquiry_reminder(m.excerpt);
    case 'account_status': {
      const words = lines.account_status[(m.status as AccountStatus) ?? 'active'];
      return { title: words.title, body: m.excerpt ? `${words.body} ${m.excerpt}` : words.body };
    }
  }
}

/** Status is words plus a mark, never colour alone. */
export function statusFill(status: TicketStatus): 'hollow' | 'half' | 'full' {
  if (status === 'open') return 'hollow';
  if (status === 'resolved' || status === 'closed') return 'full';
  return 'half';
}
