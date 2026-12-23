'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { copy } from '@/content/copy';
import { Section } from '@/design-system/primitives';
import { useMounted } from '@/lib/useMounted';
import { useSession } from './hooks/useSession';

/**
 * Pages that belong to a person. Nobody signed in is sent to sign in and comes
 * back here after; someone who has not finished onboarding finishes it first.
 * The gateway checks the account again on every call: this decides what to show.
 */
export function RequireSignIn({ children, onboarding = 'required' }: { children: ReactNode; onboarding?: 'required' | 'any' }) {
  return (
    <Suspense fallback={<Waiting />}>
      <Guard onboarding={onboarding}>{children}</Guard>
    </Suspense>
  );
}

function Waiting({ text = copy.account.loading }: { text?: string }) {
  return (
    <Section pad="tight">
      <p role="status">{text}</p>
    </Section>
  );
}

function Guard({ children, onboarding }: { children: ReactNode; onboarding: 'required' | 'any' }) {
  const mounted = useMounted();
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, isPending } = useSession();
  const needsSignIn = mounted && !isPending && !session;
  const needsOnboarding = mounted && !isPending && session && onboarding === 'required' && !session.onboarded;

  useEffect(() => {
    if (needsSignIn) router.replace(`/login?next=${encodeURIComponent(pathname ?? '/account')}`);
    else if (needsOnboarding) router.replace(`/onboarding?next=${encodeURIComponent(pathname ?? '/account')}`);
  }, [needsSignIn, needsOnboarding, pathname, router]);

  if (!mounted || isPending || !session || needsOnboarding) return <Waiting text={needsSignIn ? copy.auth.needSignIn : copy.account.loading} />;
  return <>{children}</>;
}
