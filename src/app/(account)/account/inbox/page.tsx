import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, InboxPage } from '@/features/account';

export const metadata: Metadata = { title: copy.inbox.title };

export default function Page() {
  return (
    <AccountShell>
      <Suspense>
        <InboxPage />
      </Suspense>
    </AccountShell>
  );
}
