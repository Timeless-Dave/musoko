'use server';

import { GatewayError } from '../../../ports/errors';
import { runFarmerMethod, runRegistration, type FarmerMethod } from './farmer-runner';

/**
 * The browser's door to the farmer rules on the server. The answer is plain
 * data: an error crosses as { error } and the client turns it back into a
 * GatewayError, so screens handle it exactly as they do in the demo.
 */
export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: { code: GatewayError['code']; message: string; detail: GatewayError['detail'] } };

function failure(error: unknown): ActionResult<never> {
  if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
  console.error('[musoko] farmer action failed', error);
  return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
}

export async function farmerAction(method: FarmerMethod, args: unknown[]): Promise<ActionResult<unknown>> {
  try {
    return { ok: true, value: await runFarmerMethod(method, args) };
  } catch (error) {
    return failure(error);
  }
}

export async function registerFarmerAction(input: unknown): Promise<ActionResult<{ farmerProfileId: string; userId: string }>> {
  try {
    return { ok: true, value: await runRegistration(input) };
  } catch (error) {
    return failure(error);
  }
}
