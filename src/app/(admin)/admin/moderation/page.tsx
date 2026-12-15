import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AdminShell, ModerationPage } from '@/features/admin';

export const metadata: Metadata = { title: copy.admin.nav.moderation };

export default function Page() {
  return (
    <AdminShell>
      <Suspense>
        <ModerationPage />
      </Suspense>
    </AdminShell>
  );
}
