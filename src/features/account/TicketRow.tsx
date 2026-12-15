import Link from 'next/link';
import { copy } from '@/content/copy';
import type { SupportTicket } from '@/domain/types';
import { MetaLine, StatusMark } from '@/design-system/primitives';
import { formatDate } from '@/lib/format';
import { statusFill } from './words';

/** One report in a list: the title, then reference, what it is about, status in words and a mark, and the last change. */
export function TicketRow({ ticket, href }: { ticket: SupportTicket; href: string }) {
  return (
    <li className="ticket-row">
      <Link href={href} className="ticket-row__link">
        <span className="ticket-row__title">{ticket.title}</span>
        <MetaLine as="div">
          <span>{ticket.reference}</span>
          <span>{copy.support.categoriesShort[ticket.category]}</span>
          <span className="ticket-status">
            <StatusMark fill={statusFill(ticket.status)} />
            {copy.support.status[ticket.status]}
          </span>
          <span>{copy.support.updated(formatDate(ticket.updatedAt))}</span>
        </MetaLine>
      </Link>
    </li>
  );
}
