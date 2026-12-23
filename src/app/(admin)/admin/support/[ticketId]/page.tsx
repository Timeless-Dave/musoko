import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AdminShell, SupportTicketPage } from '@/features/admin';

export const metadata: Metadata = { title: copy.admin.nav.support };

export default function Page() {
  // The page reads the id in the browser, where the data lives.
  return (
    <AdminShell>
      <Suspense>
        <SupportTicketPage />
      </Suspense>
    </AdminShell>
  );
}
