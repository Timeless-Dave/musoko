import type { FarmerProfileId, ImageRef } from '../types';

/**
 * Says whether a photo address is one this service stored for this farm. The
 * demo answers for its data URLs, the live service for its storage bucket.
 */
export type StoredPhotoCheck = (src: string, farmId: FarmerProfileId) => boolean;

/**
 * The photos a farm saves must be ones it already shows, or ones Musoko stored
 * for that farm. Never an address typed in by hand, never another farm's.
 * Returns the index of the first photo that fails, or -1.
 */
export function firstForeignPhoto(
  next: readonly Pick<ImageRef, 'src'>[],
  current: readonly Pick<ImageRef, 'src'>[],
  farmId: FarmerProfileId,
  isStored: StoredPhotoCheck,
): number {
  const known = new Set(current.map((p) => p.src));
  return next.findIndex((p) => !known.has(p.src) && !isStored(p.src, farmId));
}

/** The same photo twice in one set reads as a mistake. Keeps the first. */
export function withoutRepeats<T extends Pick<ImageRef, 'src'>>(photos: readonly T[]): T[] {
  const seen = new Set<string>();
  return photos.filter((p) => (seen.has(p.src) ? false : (seen.add(p.src), true)));
}

/** Photos that were shown before and are not any more: the stored files can go. */
export function droppedPhotos(before: readonly ImageRef[], after: readonly ImageRef[]): ImageRef[] {
  const kept = new Set(after.map((p) => p.src));
  return withoutRepeats(before.filter((p) => !kept.has(p.src)));
}

/** Every photo a farm shows: its own set and each listing's. */
export function farmPhotoSrcs(
  db: { farmer_profiles: readonly { id: FarmerProfileId; photos: readonly ImageRef[] }[]; products: readonly { farmerProfileId: FarmerProfileId; photo: ImageRef | null }[] },
  farmId: FarmerProfileId,
): ImageRef[] {
  const farm = db.farmer_profiles.find((f) => f.id === farmId);
  return [
    ...(farm?.photos ?? []),
    ...db.products.filter((p) => p.farmerProfileId === farmId && p.photo).map((p) => p.photo!),
  ];
}

/** Photos that can be stored are pictures the browser can draw. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif', 'image/gif'] as const;
