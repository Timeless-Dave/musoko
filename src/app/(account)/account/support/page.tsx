import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, SupportPage } from '@/features/account';

export const metadata: Metadata = { title: copy.support.title };

export default function Page() {
  return (
    <AccountShell>
      <Suspense>
        <SupportPage />
      </Suspense>
    </AccountShell>
  );
}
