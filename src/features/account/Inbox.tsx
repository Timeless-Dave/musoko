'use client';

import { useRouter } from 'next/navigation';
import { copy } from '@/content/copy';
import { unreadCount } from '@/domain/support';
import type { InboxMessage } from '@/domain/types';
import { EmptyState } from '@/design-system/patterns';
import { Button, MetaLine } from '@/design-system/primitives';
import { formatDate } from '@/lib/format';
import { useInbox, useMarkRead } from './hooks';
import { inboxWords } from './words';

const words = copy.inbox;

const isInquiryLine = (m: InboxMessage) => m.kind === 'inquiry_received' || m.kind === 'inquiry_reminder';

/** Every update from Musoko, newest first. Opening a line marks it read and goes to its report. */
export function InboxPage() {
  const router = useRouter();
  const { data: inbox, isPending, isError } = useInbox();
  const mark = useMarkRead();
  if (isError) return <p role="alert">{copy.account.loadFailed}</p>;
  if (isPending || !inbox) return <p role="status">{copy.account.loading}</p>;
  const unread = unreadCount(inbox);

  async function open(m: InboxMessage) {
    if (m.readAt === null) await mark.mutateAsync([m.id]).catch(() => undefined);
    if (m.ticketId) router.push(`/account/support/${m.ticketId}`);
    else if (isInquiryLine(m)) router.push('/dashboard/inquiries');
  }

  return (
    <section className="account-section" aria-labelledby="inbox-page-title">
      <div className="account-section__head">
        <h1 id="inbox-page-title" className="account-title">
          {words.title}
        </h1>
        {unread > 0 ? (
          <Button variant="link" loading={mark.isPending && mark.variables === 'all'} onClick={() => void mark.mutateAsync('all')}>
            {words.markAll}
          </Button>
        ) : null}
      </div>
      <p className="account-lead">{words.lead}</p>
      <p className="visually-hidden" role="status">
        {copy.account.unread(unread)}
      </p>
      {inbox.length === 0 ? (
        <EmptyState sentence={words.none} />
      ) : (
        <ul className="inbox-list">
          {inbox.map((m) => {
            const line = inboxWords(m);
            const unreadLine = m.readAt === null;
            return (
              <li key={m.id} className="inbox-line" data-unread={unreadLine || undefined}>
                <button type="button" className="inbox-line__button" onClick={() => void open(m)}>
                  <span className="inbox-line__title">{line.title}</span>
                  {line.body ? <span className="inbox-line__body">{line.body}</span> : null}
                  <MetaLine as="div">
                    <span>{formatDate(m.createdAt)}</span>
                    {unreadLine ? <span className="inbox-line__unread">{words.unreadMark}</span> : null}
                    {m.ticketId ? <span>{words.open}</span> : null}
                    {isInquiryLine(m) ? <span>{words.openInquiries}</span> : null}
                  </MetaLine>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
