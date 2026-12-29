import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { AdminShell, NewFarm } from '@/features/admin';

export const metadata: Metadata = { title: copy.admin.editor.newTitle };

export default function Page() {
  // ?from=<slug> starts the profile from that farm's public record, read in the browser.
  return (
    <AdminShell>
      <Suspense>
        <NewFarm />
      </Suspense>
    </AdminShell>
  );
}
