'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { copy } from '@/content/copy';
import { SUBJECT_KINDS, TICKET_CATEGORIES } from '@/domain/support';
import type { TicketCategory, TicketSubject } from '@/domain/types';
import { Button, ChoiceGroup, Field } from '@/design-system/primitives';
import { accountFailure, accountFieldWords } from '@/features/auth';
import { useCreateTicket } from './hooks';

const words = copy.support;

/** `?about=product:prod-001&label=Okra` from a "report this" link. Anything malformed is ignored. */
function subjectFrom(about: string | null, label: string | null): TicketSubject | null {
  if (!about || !label) return null;
  const [kind, id] = about.split(':');
  if (!kind || !id || !(SUBJECT_KINDS as readonly string[]).includes(kind)) return null;
  return { kind: kind as TicketSubject['kind'], id, label: label.slice(0, 160) };
}

const CATEGORY_FOR: Record<TicketSubject['kind'], TicketCategory> = { farm: 'farmer', product: 'listing', market: 'listing', pickup_location: 'listing' };

export function NewTicketPage() {
  const router = useRouter();
  const params = useSearchParams();
  const about = subjectFrom(params.get('about'), params.get('label'));
  const create = useCreateTicket();
  const [category, setCategory] = useState<TicketCategory | ''>(about ? CATEGORY_FOR[about.kind] : '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const fields = accountFieldWords(create.error);
  const problem = accountFailure(create.error, ['category', 'title', 'body']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const ticket = await create.mutateAsync({ category: category as TicketCategory, title, body, about });
      router.push(`/account/support/${ticket.id}?sent=1`);
    } catch {
      /* the fields say why */
    }
  }

  return (
    <section className="account-section account-section--narrow" aria-labelledby="new-ticket-title">
      <Link href="/account/support" className="account-back">
        {words.back}
      </Link>
      <h1 id="new-ticket-title" className="account-title">
        {words.newTitle}
      </h1>
      <p className="account-lead">{words.newLead}</p>
      {about ? (
        <p className="account-about">
          {words.aboutKinds[about.kind]}: <strong>{about.label}</strong>
        </p>
      ) : null}
      <form className="account-form" onSubmit={(e) => void submit(e)} noValidate>
        <ChoiceGroup
          legend={words.categoryLegend}
          name="category"
          value={category}
          onChange={(v) => setCategory(v as TicketCategory)}
          choices={TICKET_CATEGORIES.map((c) => ({ value: c, label: words.categories[c] }))}
          error={fields.category}
        />
        <Field label={words.titleLabel} hint={words.titleHint} value={title} onChange={(e) => setTitle(e.target.value)} error={fields.title} />
        <Field
          label={words.bodyLabel}
          hint={words.bodyHint}
          multiline
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={fields.body}
        />
        {problem ? (
          <p className="account-error" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="account-actions">
          <Button type="submit" loading={create.isPending} loadingLabel={words.sending}>
            {words.send}
          </Button>
        </div>
      </form>
    </section>
  );
}
