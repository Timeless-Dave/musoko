import type { Metadata } from 'next';
import { Suspense } from 'react';
import { copy } from '@/content/copy';
import { PickupDetail } from '@/features/farmers-markets';

export const metadata: Metadata = { title: copy.pickupPage.title };

export default function Page() {
  // The place is read in the browser, where the demo data lives.
  return (
    <Suspense>
      <PickupDetail />
    </Suspense>
  );
}
