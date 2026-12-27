import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { defaultSettings } from '@/config/settings';
import { buildSeed } from '@/data/seed';
import type { Database, FarmerProfileId, UserId } from '@/domain/types';
import { plannedWrites, type FarmSnapshot } from './farm-store';

const seed = buildSeed(new Date('2026-12-27T12:00:00Z'), defaultSettings);
const farmId = 'farm-01' as FarmerProfileId;
const userId = seed.farmer_profiles.find((f) => f.id === farmId)!.userId as UserId;
const snapshot: FarmSnapshot = { db: seed, userId, farmId };

const ownProduct = seed.products.find((p) => p.farmerProfileId === farmId)!;
const otherProduct = seed.products.find((p) => p.farmerProfileId !== farmId)!;
const edit = (db: Database, id: string, title: string): Database => ({
  ...db,
  products: db.products.map((p) => (p.id === id ? { ...p, title } : p)),
});

describe('plannedWrites, the farm store safety net', () => {
  it('writes only the row that changed', () => {
    const writes = plannedWrites(snapshot, edit(seed, ownProduct.id, 'New title'), farmId, { allowAccount: false });
    expect(writes).toHaveLength(1);
    expect(writes[0]!.table).toBe('products');
    expect(writes[0]!.upserts).toHaveLength(1);
    expect(writes[0]!.upserts[0]).toMatchObject({ id: ownProduct.id, title: 'New title' });
    expect(writes[0]!.deletes).toHaveLength(0);
  });

  it('refuses a change to another farm’s listing', () => {
    expect(() => plannedWrites(snapshot, edit(seed, otherProduct.id, 'Hijacked'), farmId, { allowAccount: false })).toThrow(
      /beyond your own farm/,
    );
  });

  it('refuses a change to another farm’s availability', () => {
    const after = {
      ...seed,
      product_availability: seed.product_availability.map((a) =>
        a.productId === otherProduct.id ? { ...a, status: 'unconfirmed' as const } : a,
      ),
    };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false })).toThrow(/beyond your own farm/);
  });

  it('refuses any change to a table the farmer never writes', () => {
    const after = { ...seed, farmers_markets: seed.farmers_markets.map((m, i) => (i === 0 ? { ...m, name: 'Renamed' } : m)) };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false })).toThrow(/tried to change farmers_markets/);
  });

  it('refuses a role change outside registration', () => {
    const after = { ...seed, user_roles: [...seed.user_roles, { userId, role: 'administrator' as const }] };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false })).toThrow(/tried to change user_roles/);
  });

  it('refuses another person’s account row even during registration', () => {
    const other = seed.account_profiles.find((a) => a.userId !== userId)!;
    const after = {
      ...seed,
      account_profiles: seed.account_profiles.map((a) => (a.userId === other.userId ? { ...a, organizationName: 'X' } : a)),
    };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: true })).toThrow(/beyond your own farm/);
  });

  it('turns a removed listing into a delete', () => {
    const after = { ...seed, products: seed.products.filter((p) => p.id !== ownProduct.id) };
    const writes = plannedWrites(snapshot, after, farmId, { allowAccount: false });
    expect(writes[0]!.deletes).toEqual([expect.objectContaining({ id: ownProduct.id })]);
  });
});
