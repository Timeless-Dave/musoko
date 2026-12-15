import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { FarmDirectory } from '@/features/farmers';

export const metadata: Metadata = { title: copy.farms.title };

export default function FarmersPage() {
  // The directory reads its search from the URL, so it renders inside Suspense.
  return (
    <Suspense>
      <FarmDirectory />
    </Suspense>
  );
}
