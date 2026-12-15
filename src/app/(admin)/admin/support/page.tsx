import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AdminShell, SupportQueuePage } from '@/features/admin';

export const metadata: Metadata = { title: copy.admin.nav.support };

export default function Page() {
  return (
    <AdminShell>
      <Suspense>
        <SupportQueuePage />
      </Suspense>
    </AdminShell>
  );
}
