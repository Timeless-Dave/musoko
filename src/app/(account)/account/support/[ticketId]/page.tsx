import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, TicketThreadPage } from '@/features/account';

export const metadata: Metadata = { title: copy.support.title };

export default function Page() {
  // The page reads the id in the browser, where the data lives.
  return (
    <AccountShell>
      <Suspense>
        <TicketThreadPage />
      </Suspense>
    </AccountShell>
  );
}
