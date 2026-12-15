import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { SignUpPage } from '@/features/auth';

export const metadata: Metadata = { title: copy.auth.signUp };

export default function Page() {
  return (
    <Suspense>
      <SignUpPage />
    </Suspense>
  );
}
