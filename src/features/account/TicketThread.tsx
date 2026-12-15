'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { copy } from '@/content/copy';
import type { TicketThread as Thread } from '@/data/ports';
import { canReporterReply } from '@/domain/support';
import { asId, type TicketId, type TicketStatus } from '@/domain/types';
import { Button, Field, MetaLine, StatusMark } from '@/design-system/primitives';
import { accountFailure, accountFieldWords } from '@/features/auth';
import { formatDate } from '@/lib/format';
import { useOwnTicket, useReplyToTicket } from './hooks';
import { statusFill } from './words';

const words = copy.support;
const STEPS: TicketStatus[] = ['open', 'in_progress', 'resolved'];

/** Where a report is: three steps, with "waiting for your reply" shown at the middle step. */
export function TicketProgress({ status }: { status: TicketStatus }) {
  const reached = status === 'open' ? 0 : status === 'in_progress' || status === 'waiting_on_you' ? 1 : 2;
  return (
    <div className="ticket-progress">
      <h2 className="visually-hidden">{words.progress}</h2>
      <ol className="ticket-progress__steps">
        {STEPS.map((step, i) => {
          const label = i === 1 && status === 'waiting_on_you' ? words.status.waiting_on_you : i === 2 && status === 'closed' ? words.status.closed : words.status[step];
          return (
            <li key={step} className="ticket-progress__step" aria-current={i === reached ? 'step' : undefined} data-done={i <= reached || undefined}>
              <StatusMark fill={i < reached ? 'full' : i === reached ? statusFill(status) : 'hollow'} size="body" />
              <span>{label}</span>
            </li>
          );
        })}
      </ol>
      <p className="ticket-progress__help">{words.statusHelp[status]}</p>
    </div>
  );
}

/** The conversation, oldest first. A status change reads as a line of its own. */
export function TicketConversation({ thread }: { thread: Thread }) {
  return (
    <section aria-labelledby="conversation-title" className="account-section">
      <h2 id="conversation-title" className="account-subtitle">
        {words.conversation}
      </h2>
      <ol className="thread">
        {thread.messages.map((m) => (
          <li key={m.id} className="thread__item" data-from={m.from}>
            <MetaLine as="div">
              <strong>{m.authorName}</strong>
              <span>{formatDate(m.createdAt)}</span>
            </MetaLine>
            {m.body ? <p className="thread__body">{m.body}</p> : null}
            {m.statusChange ? <p className="thread__status">{words.statusChangedTo(words.status[m.statusChange])}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TicketHead({ thread, back }: { thread: Thread; back: ReactNode }) {
  const t = thread.ticket;
  return (
    <header className="account-section">
      {back}
      <h1 className="account-title">{t.title}</h1>
      <MetaLine>
        <span>{t.reference}</span>
        <span>{words.categoriesShort[t.category]}</span>
        <span>{words.opened(formatDate(t.createdAt))}</span>
        {t.about ? <span>{words.about(t.about.label)}</span> : null}
      </MetaLine>
    </header>
  );
}

export function TicketThreadPage() {
  const id = asId<TicketId>(String(useParams<{ ticketId: string }>().ticketId ?? ''));
  const params = useSearchParams();
  const { data: thread, isPending, isError } = useOwnTicket(id);
  const reply = useReplyToTicket();
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const fields = accountFieldWords(reply.error);
  const problem = accountFailure(reply.error, ['body']);

  if (isError) return <p role="alert">{copy.account.loadFailed}</p>;
  if (isPending || !thread) return <p role="status">{copy.account.loading}</p>;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSent(false);
    try {
      await reply.mutateAsync({ ticketId: id, reply: { body } });
      setBody('');
      setSent(true);
    } catch {
      /* the field says why */
    }
  }

  return (
    <div className="account-section account-section--narrow">
      <p role="status" className="account-saved">
        {params.get('sent') ? words.sent(thread.ticket.reference) : sent ? words.replied : null}
      </p>
      <TicketHead
        thread={thread}
        back={
          <Link href="/account/support" className="account-back">
            {words.back}
          </Link>
        }
      />
      <TicketProgress status={thread.ticket.status} />
      <TicketConversation thread={thread} />
      {canReporterReply(thread.ticket.status) ? (
        <form className="account-form" onSubmit={(e) => void submit(e)} noValidate>
          <Field label={words.replyLabel} multiline rows={4} value={body} onChange={(e) => setBody(e.target.value)} error={fields.body} />
          {problem ? (
            <p className="account-error" role="alert">
              {problem}
            </p>
          ) : null}
          <div className="account-actions">
            <Button type="submit" loading={reply.isPending} loadingLabel={copy.common.saving}>
              {words.reply}
            </Button>
          </div>
        </form>
      ) : (
        <p className="account-note">{copy.accountErrors.ticket_closed}</p>
      )}
    </div>
  );
}
