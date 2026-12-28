import { describe, expect, it } from 'vitest';
import { asId, type FarmerProfileId, type ImageRef } from '@/domain/types';
import type { Actor } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import { DEMO_ACCOUNTS } from '../../seed';
import { isDemoPhoto } from './images';
import { createDemoServices } from './index';
import { createMemoryStorage, DEMO_STORAGE_KEY, type DemoState } from './store';

const NOW = new Date('2026-11-15T15:00:00.000Z');
const farmer: Actor = { role: 'farmer', userId: DEMO_ACCOUNTS.farmer.userId, farmerProfileId: DEMO_ACCOUNTS.farmer.farmerProfileId! };
const admin: Actor = { role: 'administrator', userId: DEMO_ACCOUNTS.administrator.userId, farmerProfileId: null };

function setup() {
  const storage = createMemoryStorage();
  const services = createDemoServices({ clock: { now: () => NOW }, storage });
  const db = () => (JSON.parse(storage.getItem(DEMO_STORAGE_KEY)!) as { state: DemoState }).state.db;
  return { services, storage, db, reopen: () => createDemoServices({ clock: { now: () => NOW }, storage }) };
}

const failure = async (promise: Promise<unknown>): Promise<GatewayError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('expected the call to reject');
};

/** What the demo store keeps after shrinking: a small WebP data URL. */
const stored = (alt: string, n = 0): ImageRef => ({ src: `data:image/webp;base64,UklGR${'A'.repeat(20 + n)}=`, alt, width: 960, height: 720 });
const create = {
  productTypeId: 'ptype-tomatoes', title: 'Slicing tomatoes', description: '', priceCents: 1500,
  presetId: 'box-5lb', licenceSelfConfirmed: false, status: 'available_now' as const, expectedMonth: null, quantity: null,
};

async function profileInput(services: ReturnType<typeof setup>['services']) {
  const own = await services.gateway.getOwnFarm(farmer);
  return {
    farmName: own.profile.farmName, farmerName: own.profile.farmerName, communityId: own.profile.communityId, intro: own.profile.intro,
    story: own.profile.story, phone: own.contact.phone, email: own.contact.email, streetAddress: own.streetAddress, openToWholesale: own.profile.openToWholesale,
  };
}

describe('photos the demo stores', () => {
  it('accepts only small WebP or JPEG data URLs', () => {
    expect(isDemoPhoto(stored('x').src)).toBe(true);
    expect(isDemoPhoto('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isDemoPhoto('https://example.com/tomato.webp')).toBe(false);
    expect(isDemoPhoto('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isDemoPhoto('data:text/html;base64,PGgxPg==')).toBe(false);
    expect(isDemoPhoto(`data:image/webp;base64,${'A'.repeat(400_001)}`)).toBe(false);
  });
});

describe('a listing photo', () => {
  it('is saved with a new listing, survives a reload, and shows to buyers', async () => {
    const { services, reopen } = setup();
    const photo = stored('Crates of red tomatoes at market');
    const created = await services.gateway.createListing(farmer, { ...create, photo });
    expect(created.product.photo).toEqual(photo);
    const again = (await reopen().gateway.listOwnListings(farmer)).find((l) => l.product.id === created.product.id)!;
    expect(again.product.photo).toEqual(photo);
    const pub = (await reopen().gateway.listPublicProducts()).find((p) => p.id === created.product.id);
    expect(pub?.photo).toEqual(photo);
  });

  it('is replaced, kept when left out, and removed with null', async () => {
    const { services } = setup();
    const created = await services.gateway.createListing(farmer, { ...create, photo: stored('first') });
    const fields = { productTypeId: create.productTypeId, title: 'Tomatoes', description: '', priceCents: 1500, presetId: 'box-5lb', licenceSelfConfirmed: false };
    expect((await services.gateway.updateListing(farmer, created.product.id, fields)).product.photo?.alt).toBe('first');
    expect((await services.gateway.updateListing(farmer, created.product.id, { ...fields, photo: stored('second', 1) })).product.photo?.alt).toBe('second');
    expect((await services.gateway.updateListing(farmer, created.product.id, { ...fields, photo: null })).product.photo).toBeNull();
  });

  it('refuses an address typed in by hand, and a photo with no description', async () => {
    const { services } = setup();
    const hand = { src: 'https://tracker.example/pixel.webp', alt: 'Tomatoes', width: 10, height: 10 };
    expect((await failure(services.gateway.createListing(farmer, { ...create, photo: hand }))).detail.fields).toEqual({ photo: 'photo_not_allowed' });
    const bare = { ...stored('x'), alt: '   ' };
    expect((await failure(services.gateway.createListing(farmer, { ...create, photo: bare }))).detail.fields).toEqual({ 'photo.alt': 'photo_alt_required' });
  });

  it('may reuse a photo the farm already shows, but never another farm’s', async () => {
    const { services } = setup();
    const own = (await services.gateway.listOwnListings(farmer)).map((l) => l.product).find((p) => p.photo)!;
    const other = (await services.gateway.listPublicProducts()).find((p) => p.farm.id !== farmer.farmerProfileId && p.photo)!;
    const reused = await services.gateway.createListing(farmer, { ...create, photo: own.photo! });
    expect(reused.product.photo?.src).toBe(own.photo!.src);
    expect((await failure(services.gateway.createListing(farmer, { ...create, photo: other.photo! }))).detail.fields).toEqual({ photo: 'photo_not_allowed' });
  });
});

describe('the farm’s photos', () => {
  it('are saved in order, without repeats, and the first leads the public profile', async () => {
    const { services, reopen } = setup();
    const a = stored('Rows of greens', 1);
    const b = stored('The stall at market', 2);
    const saved = await services.gateway.updateOwnProfile(farmer, { ...(await profileInput(services)), photos: [b, a, b] });
    expect(saved.profile.photos.map((p) => p.alt)).toEqual(['The stall at market', 'Rows of greens']);
    const own = await reopen().gateway.getOwnFarm(farmer);
    const pub = await reopen().gateway.getPublicFarmBySlug(own.profile.slug);
    expect(pub?.photos[0]?.alt).toBe('The stall at market');
  });

  it('stay as they are when the form leaves them out, or an administrator edits the profile', async () => {
    const { services, db } = setup();
    const before = (await services.gateway.getOwnFarm(farmer)).profile.photos;
    expect(before.length).toBeGreaterThan(0);
    await services.gateway.updateOwnProfile(farmer, await profileInput(services));
    expect(db().farmer_profiles.find((f) => f.id === farmer.farmerProfileId)!.photos).toEqual(before);
    await services.gateway.updateFarmAsAdmin(admin, farmer.farmerProfileId!, { ...(await profileInput(services)), photos: [] });
    expect(db().farmer_profiles.find((f) => f.id === farmer.farmerProfileId)!.photos).toEqual(before);
  });

  it('are capped, and each must be the farm’s own', async () => {
    const { services } = setup();
    const base = await profileInput(services);
    const seven = Array.from({ length: 7 }, (_, i) => stored(`Photo ${i}`, i));
    expect((await failure(services.gateway.updateOwnProfile(farmer, { ...base, photos: seven }))).detail.fields).toEqual({ photos: 'photos_too_many' });
    const foreign = { src: '/images/produce/tomatoes.avif', alt: 'Tomatoes', width: 800, height: 600 };
    const otherFarm = asId<FarmerProfileId>('farm-02');
    expect(otherFarm).not.toBe(farmer.farmerProfileId);
    expect((await failure(services.gateway.updateOwnProfile(farmer, { ...base, photos: [foreign] }))).detail.fields).toEqual({ photos: 'photo_not_allowed' });
  });
});
