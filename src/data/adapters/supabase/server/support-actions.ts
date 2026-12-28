'use server';

import { GatewayError } from '../../../ports/errors';
import type { ActionResult } from './farmer-actions';
import { runSupportAdminMethod, type SupportAdminMethod } from './support-runner';

export async function supportAdminAction(method: SupportAdminMethod, args: unknown[]): Promise<ActionResult<unknown>> {
  try {
    return { ok: true, value: await runSupportAdminMethod(method, args) };
  } catch (error) {
    if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
    console.error('[musoko] support action failed', error instanceof Error ? error.message : 'unknown');
    return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
  }
}
