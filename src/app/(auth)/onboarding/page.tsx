import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { OnboardingPage } from '@/features/auth';

export const metadata: Metadata = { title: copy.onboarding.metaTitle };

export default function Page() {
  return (
    <Suspense>
      <OnboardingPage />
    </Suspense>
  );
}
