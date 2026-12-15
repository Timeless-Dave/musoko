import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { SignInPage } from '@/features/auth';

export const metadata: Metadata = { title: copy.auth.signIn };

export default function Page() {
  return (
    <Suspense>
      <SignInPage />
    </Suspense>
  );
}
