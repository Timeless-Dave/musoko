import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, NewTicketPage } from '@/features/account';

export const metadata: Metadata = { title: copy.support.newTitle };

export default function Page() {
  return (
    <AccountShell>
      <Suspense>
        <NewTicketPage />
      </Suspense>
    </AccountShell>
  );
}
