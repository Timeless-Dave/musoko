import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { PickupPage } from '@/features/farmers-markets';

export const metadata: Metadata = { title: copy.pickupPage.title };

export default function Page() {
  // The list reads its search from the URL, so it renders inside Suspense.
  return (
    <Suspense>
      <PickupPage />
    </Suspense>
  );
}
