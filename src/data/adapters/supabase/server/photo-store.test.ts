import { describe, expect, it, vi } from 'vitest';
import { asId, type FarmerProfileId } from '@/domain/types';

vi.mock('server-only', () => ({}));
vi.mock('@/config/env', () => ({ env: { supabaseUrl: 'https://proj.supabase.co', supabaseConfigured: true } }));

import { isLivePhoto, photoUrl, storedPath } from './photo-store';

const farm = asId<FarmerProfileId>('farm-abc');
const base = 'https://proj.supabase.co/storage/v1/object/public/farm-photos/';
const file = '0b9e2f3c-1d2e-4f5a-8b9c-0d1e2f3a4b5c.webp';

describe('photos the live service stored', () => {
  it('belong to the farm whose folder holds them', () => {
    expect(photoUrl(`farm-abc/${file}`)).toBe(`${base}farm-abc/${file}`);
    expect(isLivePhoto(`${base}farm-abc/${file}`, farm)).toBe(true);
    expect(isLivePhoto(`${base}farm-other/${file}`, farm)).toBe(false);
  });

  it('refuse any other address, and paths that try to climb out of the folder', () => {
    for (const src of [
      `https://elsewhere.example/storage/v1/object/public/farm-photos/farm-abc/${file}`,
      `${base}farm-abc/../farm-other/${file}`,
      `${base}farm-abc/sub/${file}`,
      `${base}farm-abc/${file}?x=1`,
      `${base}farm-abc/photo.png`,
      `/images/produce/tomatoes.avif`,
      `data:image/webp;base64,AAAA`,
    ]) {
      expect(storedPath(src)).toBeNull();
      expect(isLivePhoto(src, farm)).toBe(false);
    }
  });
});
