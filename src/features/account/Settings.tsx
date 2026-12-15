'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { OwnAccount } from '@/data/ports';
import { copy } from '@/content/copy';
import { BUSINESS_KINDS } from '@/domain/accounts';
import type { InstitutionKind } from '@/domain/types';
import { Button, ChoiceGroup, Field, Select } from '@/design-system/primitives';
import { accountFailure, accountFieldWords, useSignOut } from '@/features/auth';
import { useCommunities, useOwnAccount, useUpdateAccount } from './hooks';

const words = copy.account.settings;

export function SettingsPage() {
  const { data: account, isPending, isError } = useOwnAccount();
  if (isError) return <p role="alert">{copy.account.loadFailed}</p>;
  if (isPending || !account) return <p role="status">{copy.account.loading}</p>;
  return <SettingsForm account={account} />;
}

function SettingsForm({ account }: { account: OwnAccount }) {
  const router = useRouter();
  const { data: communities } = useCommunities();
  const update = useUpdateAccount();
  const signOut = useSignOut();
  const [name, setName] = useState(account.displayName);
  const [kind, setKind] = useState<InstitutionKind | ''>(account.profile.businessKind ?? '');
  const [organization, setOrganization] = useState(account.profile.organizationName ?? '');
  const [town, setTown] = useState<string>(account.profile.communityId ?? '');
  const [saved, setSaved] = useState(false);
  const business = account.profile.accountType === 'business';
  const fields = accountFieldWords(update.error);
  const problem = accountFailure(update.error, ['displayName', 'businessKind', 'organizationName', 'communityId']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    try {
      await update.mutateAsync({
        displayName: name,
        businessKind: business ? kind || null : null,
        organizationName: business ? organization : null,
        communityId: town || null,
      });
      setSaved(true);
    } catch {
      /* the fields say why */
    }
  }

  return (
    <section className="account-section account-section--narrow" aria-labelledby="settings-title">
      <h1 id="settings-title" className="account-title">
        {words.title}
      </h1>
      <p className="account-lead">{words.lead}</p>
      <dl className="account-facts">
        <div>
          <dt>{words.type}</dt>
          <dd>
            {copy.accountTypes[account.profile.accountType ?? 'none']}
            {account.profile.accountType !== 'administrator' ? (
              <>
                {' · '}
                <Link href="/onboarding">{words.changeType}</Link>
              </>
            ) : null}
          </dd>
        </div>
        <div>
          <dt>{words.emailLabel}</dt>
          <dd>{account.email}</dd>
        </div>
      </dl>
      <form className="account-form" onSubmit={(e) => void submit(e)} noValidate>
        <Field label={copy.auth.name} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={fields.displayName} />
        {business ? (
          <>
            <Field
              label={copy.onboarding.orgName}
              autoComplete="organization"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              error={fields.organizationName}
            />
            <ChoiceGroup
              legend={copy.onboarding.kindLegend}
              name="settings-kind"
              value={kind}
              onChange={(v) => setKind(v as InstitutionKind)}
              choices={BUSINESS_KINDS.map((k) => ({ value: k, label: copy.institutions.kinds[k] }))}
              error={fields.businessKind}
            />
          </>
        ) : null}
        <Select label={copy.onboarding.town} value={town} onChange={(e) => setTown(e.target.value)} error={fields.communityId}>
          <option value="">{copy.onboarding.townAny}</option>
          {(communities ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {problem ? (
          <p className="account-error" role="alert">
            {problem}
          </p>
        ) : null}
        <p role="status" className="account-saved">
          {saved ? words.saved : null}
        </p>
        <div className="account-actions">
          <Button type="submit" loading={update.isPending} loadingLabel={copy.common.saving}>
            {words.save}
          </Button>
        </div>
      </form>
      <div className="account-signout">
        <p className="account-note">{words.signOutLead}</p>
        <Button variant="secondary" loading={signOut.isPending} onClick={() => void signOut.mutateAsync().then(() => router.push('/'))}>
          {copy.auth.signOut}
        </Button>
      </div>
    </section>
  );
}
