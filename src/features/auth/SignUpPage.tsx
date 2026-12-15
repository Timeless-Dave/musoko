'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { copy } from '@/content/copy';
import { safeNextPath } from '@/domain/accounts';
import { services } from '@/data';
import { Button, Field } from '@/design-system/primitives';
import { AuthFrame } from './AuthFrame';
import { accountFailure, accountFieldWords } from './errors';
import { useSignUp } from './hooks/useAuthActions';

/** Name, email, password. Everything else is asked on the onboarding page that follows. */
export function SignUpPage() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const signUp = useSignUp();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const fields = accountFieldWords(signUp.error);
  const problem = accountFailure(signUp.error, ['displayName', 'email', 'password']);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await signUp.mutateAsync({ displayName, email, password });
      setPassword('');
      router.replace(next ? `/onboarding?next=${encodeURIComponent(next)}` : '/onboarding');
    } catch {
      /* the fields say why */
    }
  }

  const signInHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login';
  return (
    <AuthFrame>
      <h1 className="auth-title">{copy.auth.signUpTitle}</h1>
      <p className="auth-lead">{copy.auth.signUpLead}</p>
      <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
        <Field
          label={copy.auth.name}
          autoComplete="name"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={fields.displayName}
        />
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
          hint={copy.auth.passwordHint}
          type="password"
          autoComplete="new-password"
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
        <Button type="submit" block loading={signUp.isPending} loadingLabel={copy.auth.creating}>
          {copy.auth.signUp}
        </Button>
      </form>
      <p className="auth-switch">
        {copy.auth.haveAccount} <Link href={signInHref}>{copy.auth.signIn}</Link>
      </p>
      {services.mode === 'demo' ? <p className="auth-note">{copy.auth.localNote}</p> : null}
    </AuthFrame>
  );
}
