'use client';

import { useEffect, useRef } from 'react';
import { services } from '@/data';
import type { CommunityId, SearchFilters } from '@/domain/types';

/** Log one search when the marketplace view settles (terms, filters, town, count). */
export function useLogSearch(
  rawTerms: string,
  filters: SearchFilters,
  communityId: CommunityId | null,
  resultCount: number | undefined,
) {
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (resultCount === undefined || communityId === null) return;
    const key = JSON.stringify({ rawTerms, filters, communityId, resultCount });
    if (lastKey.current === key) return;
    lastKey.current = key;
    // Counting a search never gets in the buyer's way: a failure is dropped.
    void services.gateway.recordSearch({ rawTerms, filters, communityId, resultCount }).catch(() => undefined);
  }, [rawTerms, filters, communityId, resultCount]);
}