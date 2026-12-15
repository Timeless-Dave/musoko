'use client';

import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { copy } from '@/content/copy';
import type { AdminPersonRow } from '@/data/ports';
import type { AccountStatus } from '@/domain/types';
import { EmptyState } from '@/design-system/patterns';
import { Button, Dialog, Field, MetaLine } from '@/design-system/primitives';
import { accountFieldWords, useSession } from '@/features/auth';
import { formatDate } from '@/lib/format';
import { failureWords } from './errors';
import { usePeople, useSetAccountStatus } from './hooks';

const words = copy.admin.people;
type Pending = { person: AdminPersonRow; status: AccountStatus } | null;

/** Everyone with an account. Pause, close or restore, always with a reason the person reads. */
export function PeoplePage() {
  const params = useSearchParams();
  const { data: session } = useSession();
  const { data: people, isPending, isError } = usePeople();
  const set = useSetAccountStatus();
  const [find, setFind] = useState(params.get('find') ?? '');
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement & HTMLAnchorElement>(null);

  if (isError) return <p role="alert">{copy.admin.loadFailed}</p>;
  if (isPending || !people) return <p role="status">{copy.admin.loading}</p>;

  const term = find.trim().toLowerCase();
  const shown = term
    ? people.filter((p) => [p.displayName, p.email ?? '', p.organizationName ?? '', p.farmName ?? ''].some((t) => t.toLowerCase().includes(term)))
    : people;

  function ask(person: AdminPersonRow, status: AccountStatus) {
    set.reset();
    setReason('');
    setFailed(null);
    setPending({ person, status });
  }

  async function confirm() {
    if (!pending) return;
    try {
      await set.mutateAsync({ userId: pending.person.userId, change: { status: pending.status, reason } });
      setMessage(words.done[pending.status](pending.person.displayName));
      setPending(null);
    } catch (error) {
      setFailed(failureWords(error));
    }
  }

  const reasonError = accountFieldWords(set.error).reason;
  const dialogTitle = pending
    ? pending.status === 'active'
      ? words.restoreTitle(pending.person.displayName)
      : pending.status === 'removed'
        ? words.removeTitle(pending.person.displayName)
        : words.suspendTitle(pending.person.displayName)
    : '';
  const dialogBody = pending ? (pending.status === 'active' ? words.restoreBody : pending.status === 'removed' ? words.removeBody : words.suspendBody) : '';

  return (
    <section className="admin-section" aria-labelledby="people-title">
      <h2 id="people-title" className="admin-title">
        {words.title}
      </h2>
      <p className="admin-lead">{words.lead}</p>
      <Field label={words.findLabel} hint={words.findHint} type="search" value={find} onChange={(e) => setFind(e.target.value)} />
      <p role="status" className="admin-status">
        {message}
      </p>
      {shown.length === 0 ? (
        <EmptyState sentence={words.none} />
      ) : (
        <ul className="admin-list">
          {shown.map((p) => {
            const self = p.userId === session?.user.id;
            return (
              <li key={p.userId} className="admin-row">
                <div className="admin-row__main">
                  <h3 className="admin-row__title">
                    {p.displayName}
                    {self ? ` (${words.you})` : ''}
                  </h3>
                  <MetaLine>
                    <span>{copy.accountTypes[p.accountType ?? 'none']}</span>
                    {p.organizationName ? <span>{p.organizationName}</span> : null}
                    {p.farmName ? <span>{words.farm(p.farmName)}</span> : null}
                    {p.email ? <span>{p.email}</span> : null}
                  </MetaLine>
                  <MetaLine>
                    <span>
                      <strong>{words.status[p.status]}</strong>
                    </span>
                    <span>{words.joined(formatDate(p.createdAt))}</span>
                    <span>{p.lastSignInAt ? words.lastIn(formatDate(p.lastSignInAt)) : words.never}</span>
                    <span>{words.reports(p.ticketCount)}</span>
                  </MetaLine>
                  {p.statusReason ? <p className="admin-note">{p.statusReason}</p> : null}
                </div>
                {self ? null : (
                  <div className="admin-row__actions">
                    {p.status === 'active' ? (
                      <>
                        <Button variant="secondary" onClick={() => ask(p, 'suspended')} aria-label={`${words.suspend}: ${p.displayName}`}>
                          {words.suspend}
                        </Button>
                        <Button variant="link" onClick={() => ask(p, 'removed')} aria-label={`${words.remove}: ${p.displayName}`}>
                          {words.remove}
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" onClick={() => ask(p, 'active')} aria-label={`${words.restore}: ${p.displayName}`}>
                        {words.restore}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !set.isPending) setPending(null);
        }}
        title={dialogTitle}
        description={dialogBody}
        closeLabel={copy.common.close}
        initialFocusRef={cancelRef}
        actions={
          <>
            <Button loading={set.isPending} loadingLabel={copy.common.saving} onClick={() => void confirm()}>
              {pending?.status === 'active' ? words.restore : pending?.status === 'removed' ? words.remove : words.suspend}
            </Button>
            <Button variant="secondary" ref={cancelRef} onClick={() => setPending(null)}>
              {copy.common.cancel}
            </Button>
          </>
        }
      >
        {pending && pending.status !== 'active' ? (
          <Field label={words.reasonLabel} hint={words.reasonHint} multiline rows={3} value={reason} onChange={(e) => setReason(e.target.value)} error={reasonError} />
        ) : null}
        {failed ? (
          <p className="dialog__error" role="alert">
            {failed}
          </p>
        ) : null}
      </Dialog>
    </section>
  );
}
