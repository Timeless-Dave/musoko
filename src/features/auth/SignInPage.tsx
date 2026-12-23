'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { copy } from '@/content/copy';
import { landingPath, safeNextPath } from '@/domain/accounts';
import { services } from '@/data';
import { Button, Field } from '@/design-system/primitives';
import { AuthFrame } from './AuthFrame';
import { accountFailure, accountFieldWords } from './errors';
import { useSignIn } from './hooks/useAuthActions';

/** One form for everyone: buyers, businesses, farmers and the Musoko team. Each lands in their own interface. */
export function SignInPage() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const signIn = useSignIn();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const fields = accountFieldWords(signIn.error);
  const problem = accountFailure(signIn.error, ['password', 'email']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const session = await signIn.mutateAsync({ email, password });
      setPassword('');
      const home = landingPath({ role: session.role, onboarded: session.onboarded, hasFarm: session.farmerProfileId !== null });
      // Onboarding comes before anywhere else; after that, back to the page that sent them here.
      router.replace(session.onboarded && next ? next : home);
    } catch {
      setPassword('');
    }
  }

  const signUpHref = next ? `/signup?next=${encodeURIComponent(next)}` : '/signup';
  return (
    <AuthFrame>
      <h1 className="auth-title">{copy.auth.signInTitle}</h1>
      <p className="auth-lead">{copy.auth.signInLead}</p>
      <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
        <Field
          label={copy.auth.email}
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fields.email}
        />
        <Field
          label={copy.auth.password}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fields.password}
        />
        {problem ? (
          <p className="auth-error" role="alert">
            {problem}
          </p>
        ) : null}
        <Button type="submit" block loading={signIn.isPending} loadingLabel={copy.auth.working}>
          {copy.auth.signIn}
        </Button>
      </form>
      <p className="auth-switch">
        {copy.auth.newHere} <Link href={signUpHref}>{copy.auth.signUp}</Link>
      </p>
      <p className="auth-switch">
        <Link href="/">{copy.auth.browseWithout}</Link>
      </p>
      {services.mode === 'demo' ? <p className="auth-note">{copy.auth.localNote}</p> : null}
    </AuthFrame>
  );
}
