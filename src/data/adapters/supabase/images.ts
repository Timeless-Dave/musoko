import { PHOTO_LIMITS } from '@/domain/farmer';
import { GatewayError } from '../../ports/errors';
import type { ImageStore } from '../../ports/images';
import { shrinkPhoto } from '../compress-photo';

/**
 * Photos on the live service: shrunk in the browser so the upload is small,
 * then stored by the server, which re-encodes them once more. The server
 * modules load only when a photo is actually sent.
 */
export function createLiveImages(): ImageStore {
  return {
    async save(file, { alt, maxWidth }) {
      const shrunk = await shrinkPhoto(file, Math.min(maxWidth, PHOTO_LIMITS.liveMaxSide), 0.85);
      if (shrunk.blob.size > PHOTO_LIMITS.uploadBytesMax) {
        throw new GatewayError('invalid', 'That photo is too large.', { fields: { photo: 'photo_too_large' } });
      }
      const form = new FormData();
      form.set('file', shrunk.blob, 'photo');
      form.set('alt', alt);
      const result = await (await import('./server/photo-actions')).uploadPhotoAction(form);
      if (result.ok) return result.value;
      throw new GatewayError(result.error.code, result.error.message, result.error.detail);
    },
    async remove(image) {
      // Best effort: a photo left behind is swept by the daily job.
      await (await import('./server/photo-actions')).discardPhotoAction(image.src).catch(() => undefined);
    },
  };
}
