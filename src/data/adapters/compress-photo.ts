import { PHOTO_LIMITS } from '@/domain/farmer';
import { GatewayError } from '../ports/errors';

export interface ShrunkPhoto {
  blob: Blob;
  width: number;
  height: number;
}

const unreadable = () =>
  new GatewayError('invalid', 'That photo could not be opened.', { fields: { photo: 'photo_unreadable' } });

/**
 * Draws a picked photo onto a canvas no larger than `maxSide` on its longest
 * side and saves it again as WebP (JPEG where the browser cannot write WebP).
 * Drawing it anew keeps only the pixels: the camera's metadata, where the
 * photo was taken included, is not carried over. The phone's rotation is
 * applied first, so the photo stands the right way up.
 */
export async function shrinkPhoto(file: Blob, maxSide: number, quality = 0.8): Promise<ShrunkPhoto> {
  if (file.size === 0) throw unreadable();
  if (file.size > PHOTO_LIMITS.pickedBytesMax) {
    throw new GatewayError('invalid', 'That photo is too large.', { fields: { photo: 'photo_too_large' } });
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw unreadable();
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw unreadable();
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = (await toBlob(canvas, 'image/webp', quality)) ?? (await toBlob(canvas, 'image/jpeg', quality));
    if (!blob) throw unreadable();
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob && blob.type === type ? blob : null), type, quality));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(unreadable());
    reader.readAsDataURL(blob);
  });
}
