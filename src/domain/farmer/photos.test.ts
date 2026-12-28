import { describe, expect, it } from 'vitest';
import { asId, type FarmerProfileId, type ImageRef } from '../types';
import { droppedPhotos, farmPhotoSrcs, firstForeignPhoto, withoutRepeats } from './photos';

const farm = asId<FarmerProfileId>('farm-1');
const other = asId<FarmerProfileId>('farm-2');
const ref = (src: string): ImageRef => ({ src, alt: src, width: 10, height: 10 });
const ours = (src: string, id: FarmerProfileId) => src.startsWith(`store/${id}/`);

describe('which photos a farm may save', () => {
  it('takes photos it already shows, or ones stored for it, and points at the first that is neither', () => {
    expect(firstForeignPhoto([ref('store/farm-1/a'), ref('/seed.avif')], [ref('/seed.avif')], farm, ours)).toBe(-1);
    expect(firstForeignPhoto([ref('store/farm-1/a'), ref('store/farm-2/b')], [], farm, ours)).toBe(1);
    expect(firstForeignPhoto([ref('https://elsewhere/x.webp')], [], farm, ours)).toBe(0);
    expect(firstForeignPhoto([ref('store/farm-1/a')], [], other, ours)).toBe(0);
  });

  it('drops repeats and keeps the first', () => {
    expect(withoutRepeats([ref('a'), ref('b'), ref('a')]).map((p) => p.src)).toEqual(['a', 'b']);
  });

  it('lets a file go only when nothing on the farm shows it any more', () => {
    expect(droppedPhotos([ref('a'), ref('b'), ref('b')], [ref('b')]).map((p) => p.src)).toEqual(['a']);
    const db = {
      farmer_profiles: [{ id: farm, photos: [ref('cover')] }, { id: other, photos: [ref('theirs')] }],
      products: [{ farmerProfileId: farm, photo: ref('tomato') }, { farmerProfileId: farm, photo: null }, { farmerProfileId: other, photo: ref('x') }],
    };
    expect(farmPhotoSrcs(db, farm).map((p) => p.src)).toEqual(['cover', 'tomato']);
  });
});
