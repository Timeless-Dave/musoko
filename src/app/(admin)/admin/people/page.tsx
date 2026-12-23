import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AdminShell, PeoplePage } from '@/features/admin';

export const metadata: Metadata = { title: copy.admin.nav.people };

export default function Page() {
  return (
    <AdminShell>
      <Suspense>
        <PeoplePage />
      </Suspense>
    </AdminShell>
  );
}
