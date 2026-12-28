import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const actor = vi.fn();
const load = vi.fn();
vi.mock('./clients', () => ({ serviceClient: () => ({}), verifiedActor: () => actor() }));
vi.mock('./farm-store', async (original) => ({
  ...(await original<typeof import('./farm-store')>()),
  loadFarmSnapshot: (...a: unknown[]) => load(...a),
}));

import { defaultSettings } from '@/config/settings';
import { buildSeed } from '@/data/seed';
import type { FarmerProfileId, UserId } from '@/domain/types';
import { plannedWrites } from './farm-store';
import { runAdminMethod, type AdminMethod } from './admin-runner';

describe('runAdminMethod', () => {
  beforeEach(() => {
    actor.mockReset();
    load.mockReset();
  });

  it.each(['buyer', 'farmer'] as const)('refuses a %s before reading anything private', async (role) => {
    actor.mockResolvedValue({ userId: 'u1', role, farmerProfileId: null, status: 'active' });
    await expect(runAdminMethod('listFarmsForAdmin', [])).rejects.toMatchObject({ code: 'forbidden' });
    expect(load).not.toHaveBeenCalled();
  });

  it('refuses a method that is not on the list', async () => {
    await expect(runAdminMethod('deleteEverything' as AdminMethod, [])).rejects.toMatchObject({ code: 'forbidden' });
    expect(actor).not.toHaveBeenCalled();
  });
});

describe('the admin write guard', () => {
  const seed = buildSeed(new Date('2026-12-27T12:00:00Z'), defaultSettings);
  const tables = ['farmer_profiles', 'farm_public_locations', 'farm_private_locations', 'farmer_private_contacts'] as const;
  const snapshot = { db: seed, userId: 'admin' as UserId, farmId: null, scope: 'admin' as const };
  const target = 'farm-01' as FarmerProfileId;

  it('refuses a change to a second farm', () => {
    const after = {
      ...seed,
      farmer_profiles: seed.farmer_profiles.map((f) => (f.id === 'farm-02' ? { ...f, farmName: 'Other' } : f)),
    };
    expect(() => plannedWrites(snapshot, after, target, { allowAccount: false, tables })).toThrow(/beyond your own farm/);
  });

  it('refuses a change to listings, even on the farm in hand', () => {
    const after = { ...seed, products: seed.products.map((p) => (p.farmerProfileId === target ? { ...p, title: 'X' } : p)) };
    expect(() => plannedWrites(snapshot, after, target, { allowAccount: false, tables })).toThrow(/tried to change products/);
  });
});
