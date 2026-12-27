'use server';

import { GatewayError } from '../../../ports/errors';
import { runAdminMethod, type AdminMethod } from './admin-runner';
import type { ActionResult } from './farmer-actions';

/** The browser's door to the administrator rules on the server. Errors cross as data, as for farmers. */
export async function adminAction(method: AdminMethod, args: unknown[]): Promise<ActionResult<unknown>> {
  try {
    return { ok: true, value: await runAdminMethod(method, args) };
  } catch (error) {
    if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
    console.error('[musoko] admin action failed', error);
    return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
  }
}
