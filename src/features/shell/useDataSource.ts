'use client';

import { useSyncExternalStore } from 'react';
import { env } from '@/config/env';
import { dataSource, type DataSource } from '@/data';

const never = () => () => {};
/** What the server rendered: it never sees the visitor's demo cookie. */
const serverSource: DataSource = env.supabaseConfigured ? 'live' : 'local';

/**
 * Where this browser's data comes from. Hydrates with the server's answer and
 * then reports the real one, so nothing that depends on it causes a mismatch.
 */
export function useDataSource(): DataSource {
  return useSyncExternalStore(never, () => dataSource, () => serverSource);
}
