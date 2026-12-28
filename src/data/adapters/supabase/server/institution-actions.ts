'use server';

import type { BulkRequestInput } from '@/domain/institutions';
import { GatewayError } from '../../../ports/errors';
import type { BulkRequestReceipt } from '../../../ports/institutions';
import type { ActionResult } from './farmer-actions';
import { runBulkRequest, runInstitutionMethod, type InstitutionMethod } from './institution-runner';

async function attempt<T>(run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
    console.error('[musoko] institution action failed', error instanceof Error ? error.message : 'unknown');
    return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
  }
}

export async function institutionAction(method: InstitutionMethod, args: unknown[]): Promise<ActionResult<unknown>> {
  return attempt(() => runInstitutionMethod(method, args));
}

export async function bulkRequestAction(input: BulkRequestInput, signals: unknown): Promise<ActionResult<BulkRequestReceipt>> {
  return attempt(() => runBulkRequest(input, signals));
}
