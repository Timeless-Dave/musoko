'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import type { OwnAccount } from '@/data/ports';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { copy } from '@/content/copy';
import { services } from '@/data';
import { BUSINESS_KINDS, SELF_SERVE_ACCOUNT_TYPES, safeNextPath, type OnboardingInput } from '@/domain/accounts';
import type { InstitutionKind } from '@/domain/types';
import { Button, ChoiceGroup, Field, Select } from '@/design-system/primitives';
import { AuthFrame } from './AuthFrame';
import { accountFailure, accountFieldWords } from './errors';
import { SESSION_KEY, useActor, useSession } from './hooks/useSession';
import { RequireSignIn } from './RequireSignIn';

type SelfServe = (typeof SELF_SERVE_ACCOUNT_TYPES)[number];
type Step = 'type' | 'details' | 'how';
const words = copy.onboarding;

export function OnboardingPage() {
  return (
    <RequireSignIn onboarding="any">
      <Onboarding />
    </RequireSignIn>
  );
}

/**
 * Three short steps: how you will use Musoko, a few details, and how Musoko
 * works for you. The choice is saved at the end of step two, so a reload on
 * step three loses nothing.
 */
function Onboarding() {
  const actor = useActor();
  const { data: account, isPending } = useQuery({
    queryKey: ['own', 'account', actor?.userId],
    queryFn: () => services.gateway.getOwnAccount(actor!),
    enabled: actor !== null,
  });
  if (isPending) return <p role="status">{copy.account.loading}</p>;
  // Coming back to change the choice: the steps start from what is saved.
  return <Steps saved={account ?? null} />;
}

function Steps({ saved }: { saved: OwnAccount | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const actor = useActor();
  const { data: communities } = useQuery({ queryKey: ['public', 'communities'], queryFn: () => services.gateway.listCommunities() });

  const [step, setStep] = useState<Step>('type');
  const savedType = saved?.profile.accountType;
  const [type, setType] = useState<SelfServe | ''>(savedType && savedType !== 'administrator' ? savedType : '');
  const [kind, setKind] = useState<InstitutionKind | ''>(saved?.profile.businessKind ?? '');
  const [organization, setOrganization] = useState(saved?.profile.organizationName ?? '');
  const [town, setTown] = useState<string>(saved?.profile.communityId ?? '');

  useEffect(() => {
    if (session?.role === 'administrator') router.replace('/admin');
  }, [session, router]);

  const save = useMutation({
    mutationFn: (input: OnboardingInput) => services.gateway.completeOnboarding(actor!, input),
    onSuccess: async () => {
      await queryClient.refetchQueries({ queryKey: SESSION_KEY });
      await queryClient.invalidateQueries({ queryKey: ['own'] });
    },
  });
  const fields = accountFieldWords(save.error);
  const problem = accountFailure(save.error, ['businessKind', 'organizationName', 'communityId']);

  async function submitDetails(event: FormEvent) {
    event.preventDefault();
    if (!type) return;
    try {
      await save.mutateAsync({
        accountType: type,
        businessKind: type === 'business' ? kind || null : null,
        organizationName: type === 'business' ? organization.trim() || null : null,
        communityId: town || null,
      });
      setStep('how');
    } catch {
      /* the fields say why */
    }
  }

  function finish() {
    if (type === 'farmer') router.push(session?.farmerProfileId ? '/dashboard' : '/join');
    else if (next) router.push(next);
    else router.push(type === 'business' ? '/account' : '/food');
  }

  const name = session?.user.displayName ?? '';
  const stepNumber = step === 'type' ? 1 : step === 'details' ? 2 : 3;

  return (
    <AuthFrame photo={step !== 'how'}>
      <p className="auth-step">{words.stepOf(stepNumber, 3)}</p>

      {step === 'type' ? (
        <form
          className="auth-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (type) setStep('details');
          }}
        >
          <h1 className="auth-title">{words.hello(name)}</h1>
          <ChoiceGroup
            legend={words.typeTitle}
            hint={words.typeLead}
            name="account-type"
            value={type}
            onChange={(v) => setType(v as SelfServe)}
            choices={SELF_SERVE_ACCOUNT_TYPES.map((t) => ({ value: t, label: words.types[t].label, detail: words.types[t].detail }))}
            error={fields.accountType}
          />
          <Button type="submit" block disabled={!type}>
            {words.next}
          </Button>
        </form>
      ) : null}

      {step === 'details' ? (
        <form className="auth-form" onSubmit={(e) => void submitDetails(e)} noValidate>
          <h1 className="auth-title">{words.detailsTitle}</h1>
          <p className="auth-lead">{type === 'business' ? words.detailsLeadBusiness : words.detailsLead}</p>
          {type === 'business' ? (
            <>
              <ChoiceGroup
                legend={words.kindLegend}
                name="business-kind"
                value={kind}
                onChange={(v) => setKind(v as InstitutionKind)}
                choices={BUSINESS_KINDS.map((k) => ({ value: k, label: copy.institutions.kinds[k] }))}
                error={fields.businessKind}
              />
              <Field
                label={words.orgName}
                autoComplete="organization"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                error={fields.organizationName}
              />
            </>
          ) : null}
          <Select label={words.town} value={town} onChange={(e) => setTown(e.target.value)} error={fields.communityId}>
            <option value="">{words.townAny}</option>
            {(communities ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {problem ? (
            <p className="auth-error" role="alert">
              {problem}
            </p>
          ) : null}
          <div className="auth-actions">
            <Button type="submit" loading={save.isPending} loadingLabel={copy.common.saving}>
              {words.save}
            </Button>
            <Button variant="secondary" onClick={() => setStep('type')}>
              {words.back}
            </Button>
          </div>
        </form>
      ) : null}

      {step === 'how' && type ? (
        <div className="auth-form">
          <p className="auth-saved" role="status">
            {words.saved}
          </p>
          <h1 className="auth-title">{words.howTitle}</h1>
          <ol className="how-steps">
            {words.how[type].map((item) => (
              <li key={item.title} className="how-steps__item">
                <h2 className="how-steps__title">{item.title}</h2>
                <p className="how-steps__body">{item.body}</p>
              </li>
            ))}
          </ol>
          <Button onClick={finish}>
            {type === 'farmer' ? words.startFarmer : type === 'business' ? words.startBusiness : words.startIndividual}
          </Button>
        </div>
      ) : null}
    </AuthFrame>
  );
}
