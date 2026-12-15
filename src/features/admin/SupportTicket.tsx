'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { TicketThread } from '@/data/ports';
import { copy } from '@/content/copy';
import { TICKET_PRIORITIES, TICKET_STATUSES } from '@/domain/support';
import { asId, type TicketId, type TicketPriority, type TicketStatus } from '@/domain/types';
import { Button, ChoiceGroup, Field, MetaLine, Select } from '@/design-system/primitives';
import { TicketConversation, TicketHead, TicketProgress } from '@/features/account';
import { accountFailure, accountFieldWords } from '@/features/auth';
import { useAdminTicket, useRespondToTicket } from './hooks';

const words = copy.admin.support;

/** One report: who sent it, what it is about, the conversation, and the team's response. */
export function SupportTicketPage() {
  const id = asId<TicketId>(String(useParams<{ ticketId: string }>().ticketId ?? ''));
  const { data: thread, isPending, isError } = useAdminTicket(id);
  const [done, setDone] = useState<string | null>(null);

  if (isError) return <p role="alert">{copy.admin.loadFailed}</p>;
  if (isPending || !thread) return <p role="status">{copy.admin.loading}</p>;
  const { reporter, ticket } = thread;
  const aboutHref = ticket.about ? `/admin/moderation?find=${encodeURIComponent(ticket.about.label)}` : null;

  return (
    <div className="admin-section">
      <TicketHead
        thread={thread}
        back={
          <Link href="/admin/support" className="account-back">
            {words.back}
          </Link>
        }
      />
      <section className="admin-panel" aria-labelledby="reporter-title">
        <h2 id="reporter-title" className="admin-subtitle">
          {words.reporter}
        </h2>
        <p>
          <strong>{reporter.displayName}</strong>
        </p>
        <MetaLine>
          <span>{copy.accountTypes[reporter.accountType ?? 'none']}</span>
          {reporter.organizationName ? <span>{reporter.organizationName}</span> : null}
          <span>{reporter.email}</span>
        </MetaLine>
        <div className="admin-links">
          <Link href={`/admin/people?find=${encodeURIComponent(reporter.email)}`}>{words.person}</Link>
          {aboutHref ? <Link href={aboutHref}>{words.moderate}</Link> : null}
        </div>
      </section>
      <TicketProgress status={ticket.status} />
      <TicketConversation thread={thread} />
      <section className="admin-panel" aria-labelledby="respond-title">
        <h2 id="respond-title" className="admin-subtitle">
          {words.respondTitle}
        </h2>
        <p role="status" className="admin-status">
          {done}
        </p>
        {/* Keyed on the last change, so the form starts again from the ticket as it now stands. */}
        <RespondForm key={`${ticket.id}:${ticket.updatedAt}`} thread={thread} onDone={setDone} />
      </section>
    </div>
  );
}

function RespondForm({ thread, onDone }: { thread: TicketThread; onDone: (message: string | null) => void }) {
  const respond = useRespondToTicket();
  const { ticket } = thread;
  const [body, setBody] = useState('');
  // A new report is usually picked up: suggest "being looked at".
  const [status, setStatus] = useState<TicketStatus>(ticket.status === 'open' ? 'in_progress' : ticket.status);
  const [priority, setPriority] = useState<TicketPriority>(ticket.priority);
  const fields = accountFieldWords(respond.error);
  const problem = accountFailure(respond.error, ['body']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    onDone(null);
    try {
      await respond.mutateAsync({ ticketId: ticket.id, response: { body, status, priority } });
      onDone(body.trim() ? words.sent : words.updated);
    } catch {
      /* the field says why */
    }
  }

  return (
        <form className="account-form" onSubmit={(e) => void submit(e)} noValidate>
          <Field label={words.replyLabel} hint={words.replyHint} multiline rows={5} value={body} onChange={(e) => setBody(e.target.value)} error={fields.body} />
          <Select label={words.statusLabel} value={status} onChange={(e) => setStatus(e.target.value as TicketStatus)}>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {copy.support.status[s]}
              </option>
            ))}
          </Select>
          <ChoiceGroup
            legend={words.priorityLabel}
            name="ticket-priority"
            layout="chips"
            value={priority}
            onChange={(v) => setPriority(v as TicketPriority)}
            choices={TICKET_PRIORITIES.map((p) => ({ value: p, label: words.priority[p] }))}
          />
          {problem ? (
            <p className="admin-error" role="alert">
              {problem}
            </p>
          ) : null}
          <div className="account-actions">
            <Button type="submit" loading={respond.isPending} loadingLabel={copy.common.saving}>
              {words.send}
            </Button>
          </div>
        </form>
  );
}
