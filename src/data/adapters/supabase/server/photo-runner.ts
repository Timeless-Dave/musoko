import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp, { type OutputInfo } from 'sharp';
import { PHOTO_LIMITS } from '@/domain/farmer';
import type { FarmerProfileId, ImageRef } from '@/domain/types';
import { GatewayError } from '../../../ports/errors';
import { serviceClient, verifiedActor } from './clients';
import { deleteStoredPhotos, isLivePhoto, PHOTO_BUCKET, photoUrl, storedPath } from './photo-store';

const invalid = (code: string) => new GatewayError('invalid', 'That photo cannot be used.', { fields: { photo: code } });

/** The farm of the signed-in farmer. Only a farmer, for their own farm, stores photos. */
async function ownFarm(service: SupabaseClient): Promise<FarmerProfileId> {
  const actor = await verifiedActor(service);
  if (actor.role !== 'farmer' && actor.role !== 'administrator') throw new GatewayError('forbidden', 'Only a farmer can add photos.');
  if (!actor.farmerProfileId) throw new GatewayError('forbidden', 'Register your farm before adding photos.');
  return actor.farmerProfileId;
}

/** Every photo the farm shows now: its own set and each listing's. */
async function shownPhotos(service: SupabaseClient, farmId: FarmerProfileId): Promise<Set<string>> {
  const [farm, products] = await Promise.all([
    service.from('farmer_profiles').select('photos').eq('id', farmId).maybeSingle(),
    service.from('products').select('photo').eq('farmer_profile_id', farmId),
  ]);
  if (farm.error || products.error) throw new GatewayError('not_configured', 'Musoko could not check your photos. Try again.');
  const photos = [...((farm.data?.photos as ImageRef[] | null) ?? []), ...(products.data ?? []).map((r) => r.photo as ImageRef | null)];
  return new Set(photos.filter((p): p is ImageRef => Boolean(p?.src)).map((p) => p.src));
}

/**
 * Stores one photo for the signed-in farmer's farm. The browser has already
 * shrunk it; the server decodes it again and writes a fresh WebP, so whatever
 * the file carried besides pixels (the camera's location among it) is gone,
 * even from a file that did not come through the page. Nothing is shown to
 * buyers until the farmer saves the listing or profile that uses it.
 */
export async function runUploadPhoto(form: FormData): Promise<ImageRef> {
  const file = form.get('file');
  const alt = String(form.get('alt') ?? '').trim().slice(0, PHOTO_LIMITS.altMax);
  if (!(file instanceof Blob) || file.size === 0) throw invalid('photo_unreadable');
  if (file.size > PHOTO_LIMITS.uploadBytesMax) throw invalid('photo_too_large');

  const service = serviceClient();
  const farmId = await ownFarm(service);

  const folder = service.storage.from(PHOTO_BUCKET);
  const recent = await folder.list(farmId, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
  if (recent.error) throw new GatewayError('not_configured', 'Musoko could not store the photo. Try again.');
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const lastHour = (recent.data ?? []).map((o) => (o.created_at ? Date.parse(o.created_at) : 0)).filter((at) => at > hourAgo);
  if (lastHour.length >= PHOTO_LIMITS.uploadsPerHour) {
    const oldest = Math.min(...lastHour);
    throw new GatewayError('rate_limited', 'Too many photos in an hour.', { retryAt: new Date(oldest + 60 * 60 * 1000).toISOString() });
  }

  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 50_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: PHOTO_LIMITS.liveMaxSide, height: PHOTO_LIMITS.liveMaxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw invalid('photo_unreadable');
  }

  const path = `${farmId}/${randomUUID()}.webp`;
  const stored = await folder.upload(path, output.data, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
  if (stored.error) throw new GatewayError('not_configured', 'Musoko could not store the photo. Try again.');
  return { src: photoUrl(path), alt: alt || 'Photo from the farm', width: output.info.width, height: output.info.height };
}

/**
 * Drops a photo the farmer uploaded and then let go of before saving. A photo
 * the farm still shows is left alone: saving without it is what removes it.
 */
export async function runDiscardPhoto(src: unknown): Promise<void> {
  if (typeof src !== 'string') return;
  const service = serviceClient();
  const farmId = await ownFarm(service);
  if (!isLivePhoto(src, farmId)) return;
  if ((await shownPhotos(service, farmId)).has(src)) return;
  await deleteStoredPhotos(service, [{ src }]);
}

/**
 * The daily sweep: files uploaded more than a day ago that no farm or listing
 * shows (picked and never saved, or left behind by a failed removal).
 */
export async function sweepUnusedPhotos(service: SupabaseClient, now: Date): Promise<number> {
  const bucket = service.storage.from(PHOTO_BUCKET);
  const folders = await bucket.list('', { limit: 1000 });
  if (folders.error) return 0;
  const [farms, products] = await Promise.all([
    service.from('farmer_profiles').select('photos'),
    service.from('products').select('photo'),
  ]);
  if (farms.error || products.error) return 0;
  const shown = new Set(
    [...(farms.data ?? []).flatMap((r) => (r.photos as ImageRef[] | null) ?? []), ...(products.data ?? []).map((r) => r.photo as ImageRef | null)]
      .filter((p): p is ImageRef => Boolean(p?.src))
      .map((p) => storedPath(p.src))
      .filter((p): p is string => p !== null),
  );
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const unused: string[] = [];
  for (const folder of folders.data ?? []) {
    if (folder.id) continue; // a loose file at the top, not a farm's folder
    const files = await bucket.list(folder.name, { limit: 1000 });
    for (const file of files.data ?? []) {
      const path = `${folder.name}/${file.name}`;
      if (!shown.has(path) && file.created_at && Date.parse(file.created_at) < dayAgo) unused.push(path);
    }
  }
  if (unused.length === 0) return 0;
  const { error } = await bucket.remove(unused);
  return error ? 0 : unused.length;
}
