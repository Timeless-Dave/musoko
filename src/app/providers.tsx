'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { services } from '@/data';
import { FaviconSync, ThemeProvider } from '@/design-system/theme';
import { useScheduledJobs } from '@/features/shell';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: false } } }),
  );

  // Reminders, auto-close and retention run on load and on a slow interval while data is kept in the browser.
  useScheduledJobs();

  // Every screen follows every saved change, sign-in and sign-out.
  useEffect(() => services.demo?.subscribe(() => void queryClient.invalidateQueries()), [queryClient]);

  // Live sign-in and sign-out from another tab, or a token that ran out, refresh the session.
  useEffect(
    () => (services.mode === 'live' ? services.auth.subscribe(() => void queryClient.invalidateQueries()) : undefined),
    [queryClient],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <NuqsAdapter>
        <ThemeProvider>
          <FaviconSync />
          {children}
        </ThemeProvider>
      </NuqsAdapter>
    </QueryClientProvider>
  );
}
