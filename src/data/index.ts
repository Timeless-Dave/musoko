import { env } from '@/config/env';
import { createDemoServices } from './adapters/demo';
import { createLiveServices } from './adapters/supabase';
import { chooseDataSource, type DataSource } from './mode';
import type { Services } from './ports';

/**
 * Chosen once per page load. In the browser the demo cookie decides; on the
 * server there is no visitor here, so it is live when Supabase is configured.
 * Screens read data on the client, so the two never disagree on what is shown.
 */
export const dataSource: DataSource = chooseDataSource(
  env.supabaseConfigured,
  typeof document === 'undefined' ? null : document.cookie,
);

export const services: Services = dataSource === 'live' ? createLiveServices() : createDemoServices();
export { DEMO_COOKIE, type DataSource } from './mode';
export type { Services } from './ports';
