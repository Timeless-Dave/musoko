import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, AccountOverview } from '@/features/account';

export const metadata: Metadata = { title: copy.account.nav.overview };

export default function Page() {
  return (
    <AccountShell>
      <Suspense>
        <AccountOverview />
      </Suspense>
    </AccountShell>
  );
}
