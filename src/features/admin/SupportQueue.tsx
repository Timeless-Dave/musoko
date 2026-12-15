'use client';

import Link from 'next/link';
import { useState } from 'react';
import { copy } from '@/content/copy';
import type { AdminTicketRow } from '@/data/ports';
import { isTicketActive } from '@/domain/support';
import { EmptyState } from '@/design-system/patterns';
import { ChoiceGroup, MetaLine, StatusMark } from '@/design-system/primitives';
import { statusFill } from '@/features/account';
import { formatDate } from '@/lib/format';
import { useAdminTickets } from './hooks';

const words = copy.admin.support;
type Filter = 'active' | 'waiting' | 'done' | 'all';

const matches: Record<Filter, (row: AdminTicketRow) => boolean> = {
  active: (r) => r.ticket.status === 'open' || r.ticket.status === 'in_progress',
  waiting: (r) => r.ticket.status === 'waiting_on_you',
  done: (r) => !isTicketActive(r.ticket.status),
  all: () => true,
};

/** Everything people reported, in the order the team should take it. */
export function SupportQueuePage() {
  const { data: rows, isPending, isError } = useAdminTickets();
  const [filter, setFilter] = useState<Filter>('active');
  if (isError) return <p role="alert">{copy.admin.loadFailed}</p>;
  if (isPending || !rows) return <p role="status">{copy.admin.loading}</p>;
  const shown = rows.filter(matches[filter]);
  const count = (f: Filter) => rows.filter(matches[f]).length;

  return (
    <section className="admin-section" aria-labelledby="support-queue-title">
      <h2 id="support-queue-title" className="admin-title">
        {words.title}
      </h2>
      <p className="admin-lead">{words.lead}</p>
      <ChoiceGroup
        legend={words.filterLabel}
        name="admin-support-filter"
        layout="chips"
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
        choices={(['active', 'waiting', 'done', 'all'] as const).map((f) => ({ value: f, label: `${words.filters[f]} (${count(f)})` }))}
      />
      {shown.length === 0 ? (
        <EmptyState sentence={words.none} />
      ) : (
        <ul className="ticket-list">
          {shown.map(({ ticket, reporter, messageCount }) => (
            <li key={ticket.id} className="ticket-row">
              <Link href={`/admin/support/${ticket.id}`} className="ticket-row__link">
                <span className="ticket-row__title">
                  {ticket.priority === 'urgent' ? <strong className="ticket-row__urgent">{words.urgent}: </strong> : null}
                  {ticket.title}
                </span>
                <MetaLine as="div">
                  <span>{ticket.reference}</span>
                  <span>{copy.support.categoriesShort[ticket.category]}</span>
                  <span className="ticket-status">
                    <StatusMark fill={statusFill(ticket.status)} />
                    {copy.support.status[ticket.status]}
                  </span>
                  <span>{words.from(reporter.organizationName ? `${reporter.displayName}, ${reporter.organizationName}` : reporter.displayName)}</span>
                  <span>{words.messages(messageCount)}</span>
                  <span>{copy.support.updated(formatDate(ticket.updatedAt))}</span>
                </MetaLine>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
