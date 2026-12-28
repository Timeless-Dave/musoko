import { timingSafeEqual } from 'node:crypto';
import { env } from '@/config/env';
import { runDailyJobs } from '@/data/scheduled';

/**
 * Vercel Cron calls this once a day (vercel.json) with the project's
 * CRON_SECRET as a bearer token. Anyone else gets 401 and nothing runs.
 * The answer is counts only. Reading the request keeps it dynamic.
 */

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!authorised(request)) return Response.json({ ok: false }, { status: 401 });
  if (!env.supabaseConfigured) return Response.json({ ok: true, skipped: 'not on the live service' });
  try {
    return Response.json({ ok: true, ...(await runDailyJobs()) });
  } catch (error) {
    console.error('[musoko] daily jobs failed', error instanceof Error ? error.message : 'unknown');
    return Response.json({ ok: false }, { status: 500 });
  }
}
