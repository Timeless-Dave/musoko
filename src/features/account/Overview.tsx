'use client';

import Link from 'next/link';
import { copy } from '@/content/copy';
import { isTicketActive, unreadCount } from '@/domain/support';
import { Button, MetaLine } from '@/design-system/primitives';
import { useSession } from '@/features/auth';
import { formatDate } from '@/lib/format';
import { useInbox, useOwnAccount, useOwnTickets } from './hooks';
import { TicketRow } from './TicketRow';
import { inboxWords } from './words';

const words = copy.account;

/** The person's own home: who they are, where to go next, the latest inbox lines and reports. */
export function AccountOverview() {
  const { data: session } = useSession();
  const { data: account } = useOwnAccount();
  const { data: inbox } = useInbox();
  const { data: tickets } = useOwnTickets();
  if (!session) return null;

  const business = session.accountType === 'business';
  const unread = inbox ? unreadCount(inbox) : 0;
  const open = (tickets ?? []).filter((t) => isTicketActive(t.status)).length;
  const quick = [words.quick.food, words.quick.farms, ...(business ? [words.quick.institutions] : []), words.quick.report];

  return (
    <>
      <header className="account-head">
        <h1 className="account-head__name">{words.greeting(session.user.displayName)}</h1>
        <MetaLine>
          <span>{copy.accountTypes[session.accountType ?? 'none']}</span>
          {account?.profile.organizationName ? <span>{account.profile.organizationName}</span> : null}
          {account?.profile.businessKind ? <span>{copy.institutions.kinds[account.profile.businessKind]}</span> : null}
          {account?.town ? <span>{account.town}</span> : null}
        </MetaLine>
        <MetaLine>
          <span>{words.unread(unread)}</span>
          <span>{words.openReports(open)}</span>
        </MetaLine>
      </header>

      <section className="account-section" aria-labelledby="quick-title">
        <h2 id="quick-title" className="account-subtitle">
          {words.quick.title}
        </h2>
        <ul className="quick-links">
          {quick.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="quick-links__link">
                {item.title}
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="account-section" aria-labelledby="inbox-title">
        <div className="account-section__head">
          <h2 id="inbox-title" className="account-subtitle">
            {words.recentInbox}
          </h2>
          <Link href="/account/inbox">{words.seeInbox}</Link>
        </div>
        {inbox && inbox.length > 0 ? (
          <ul className="inbox-list">
            {inbox.slice(0, 3).map((m) => {
              const line = inboxWords(m);
              return (
                <li key={m.id} className="inbox-line" data-unread={m.readAt === null || undefined}>
                  <span className="inbox-line__title">{line.title}</span>
                  <MetaLine>
                    <span>{formatDate(m.createdAt)}</span>
                    {m.readAt === null ? <span>{copy.inbox.unreadMark}</span> : null}
                  </MetaLine>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="account-note">{copy.inbox.none}</p>
        )}
      </section>

      <section className="account-section" aria-labelledby="reports-title">
        <div className="account-section__head">
          <h2 id="reports-title" className="account-subtitle">
            {words.recentReports}
          </h2>
          <Link href="/account/support">{words.seeReports}</Link>
        </div>
        {tickets && tickets.length > 0 ? (
          <ul className="ticket-list">
            {tickets.slice(0, 3).map((t) => (
              <TicketRow key={t.id} ticket={t} href={`/account/support/${t.id}`} />
            ))}
          </ul>
        ) : (
          <div className="account-stack">
            <p className="account-note">{copy.support.none}</p>
            <Button href="/account/support/new" variant="secondary">
              {copy.support.new}
            </Button>
          </div>
        )}
      </section>
    </>
  );
}
