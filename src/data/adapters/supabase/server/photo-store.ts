import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/config/env';
import type { FarmerProfileId, ImageRef } from '@/domain/types';

/** The public bucket of farm and listing photos. Only the server writes to it. */
export const PHOTO_BUCKET = 'farm-photos';

const FILE = /^[a-z0-9-]{8,64}\.webp$/;

function publicBase(): string {
  return `${env.supabaseUrl!.replace(/\/+$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/`;
}

/** The public address of a stored object. */
export function photoUrl(path: string): string {
  return publicBase() + path;
}

/** The object path of a photo this service stored, or null for any other address. */
export function storedPath(src: string): string | null {
  if (!env.supabaseUrl || !src.startsWith(publicBase())) return null;
  const path = src.slice(publicBase().length);
  const [farm, file, ...rest] = path.split('/');
  if (!farm || !file || rest.length > 0 || !FILE.test(file) || !/^[A-Za-z0-9_-]{1,80}$/.test(farm)) return null;
  return path;
}

/** A photo this service stored for this farm: in the farm's own folder, nobody else's. */
export function isLivePhoto(src: string, farmId: FarmerProfileId): boolean {
  const path = storedPath(src);
  return path !== null && path.startsWith(`${farmId}/`);
}

/**
 * Deletes stored photos nobody shows any more. Best effort: a file left
 * behind is swept by the daily job, so a failure here never undoes a save.
 */
export async function deleteStoredPhotos(service: SupabaseClient, photos: readonly Pick<ImageRef, 'src'>[]): Promise<number> {
  const paths = [...new Set(photos.map((p) => storedPath(p.src)).filter((p): p is string => p !== null))];
  if (paths.length === 0) return 0;
  const { error } = await service.storage.from(PHOTO_BUCKET).remove(paths);
  if (error) {
    console.error('[musoko] photo removal failed', error.message);
    return 0;
  }
  return paths.length;
}
