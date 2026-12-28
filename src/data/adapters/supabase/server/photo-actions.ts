'use server';

import type { ImageRef } from '@/domain/types';
import { GatewayError } from '../../../ports/errors';
import type { ActionResult } from './farmer-actions';
import { runDiscardPhoto, runUploadPhoto } from './photo-runner';

function failure(error: unknown): ActionResult<never> {
  if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
  console.error('[musoko] photo action failed', error);
  return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
}

/** The browser sends one shrunk photo; the answer is where it is stored. */
export async function uploadPhotoAction(form: FormData): Promise<ActionResult<ImageRef>> {
  try {
    return { ok: true, value: await runUploadPhoto(form) };
  } catch (error) {
    return failure(error);
  }
}

export async function discardPhotoAction(src: string): Promise<ActionResult<null>> {
  try {
    await runDiscardPhoto(src);
    return { ok: true, value: null };
  } catch (error) {
    return failure(error);
  }
}
