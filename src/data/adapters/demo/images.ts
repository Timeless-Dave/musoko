import { PHOTO_LIMITS } from '@/domain/farmer';
import type { ImageStore } from '../../ports/images';
import { blobToDataUrl, shrinkPhoto } from '../compress-photo';

const DATA_URL = /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+=*$/;

/** A photo the demo stored: a small WebP or JPEG kept in the browser, nothing fetched from elsewhere. */
export function isDemoPhoto(src: string): boolean {
  return src.length <= PHOTO_LIMITS.srcMax && DATA_URL.test(src);
}

/**
 * The demo keeps photos in the browser: shrunk, re-encoded and stored inside
 * the listing or the farm as a data URL, so they survive a reload with the
 * rest of the sample data. Nothing leaves the browser.
 */
export function createDemoImages(): ImageStore {
  return {
    async save(file, { alt, maxWidth }) {
      const shrunk = await shrinkPhoto(file, Math.min(maxWidth, PHOTO_LIMITS.demoMaxSide), 0.72);
      return { src: await blobToDataUrl(shrunk.blob), alt, width: shrunk.width, height: shrunk.height };
    },
    // The photo lives inside the record that shows it; dropping it there is the removal.
    async remove() {},
  };
}
