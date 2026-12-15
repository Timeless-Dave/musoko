import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AccountShell, SettingsPage } from '@/features/account';

export const metadata: Metadata = { title: copy.account.settings.title };

export default function Page() {
  return (
    <AccountShell>
      <Suspense>
        <SettingsPage />
      </Suspense>
    </AccountShell>
  );
}
