import 'server-only';

/**
 * The one door from a route to the scheduled job on the live service. Kept
 * apart from '@/data' so nothing in the browser bundle can reach it.
 */
export { runDailyJobs, type DailyJobsResult } from './adapters/supabase/server/jobs-runner';
