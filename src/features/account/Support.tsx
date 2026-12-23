'use client';

import { copy } from '@/content/copy';
import { EmptyState } from '@/design-system/patterns';
import { Button } from '@/design-system/primitives';
import { useOwnTickets } from './hooks';
import { TicketRow } from './TicketRow';

const words = copy.support;

/** The person's reports, what is still moving first. */
export function SupportPage() {
  const { data: tickets, isPending, isError } = useOwnTickets();
  return (
    <section className="account-section" aria-labelledby="support-title">
      <div className="account-section__head">
        <h1 id="support-title" className="account-title">
          {words.title}
        </h1>
        <Button href="/account/support/new">{words.new}</Button>
      </div>
      <p className="account-lead">{words.lead}</p>
      {isError ? (
        <p role="alert">{copy.account.loadFailed}</p>
      ) : isPending || !tickets ? (
        <p role="status">{copy.account.loading}</p>
      ) : tickets.length === 0 ? (
        <EmptyState sentence={words.none} />
      ) : (
        <ul className="ticket-list">
          {tickets.map((t) => (
            <TicketRow key={t.id} ticket={t} href={`/account/support/${t.id}`} />
          ))}
        </ul>
      )}
    </section>
  );
}
