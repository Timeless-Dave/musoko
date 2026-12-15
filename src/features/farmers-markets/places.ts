'use client';

import { useMemo } from 'react';
import type { CommunityId, OpeningHours } from '@/domain/types';
import { useMilesFrom, usePublicFarms, usePublicMarkets, usePublicPickupLocations, useSelectedCommunity } from '@/features/catalogue';

/** A farm that collects at a place, with the pickup option a buyer would choose. */
export interface PlaceFarm {
  slug: string;
  farmName: string;
  town: string;
  /** The farm's own pickup option at this place, so an inquiry can start with it chosen. */
  optionId: string | null;
  schedule: OpeningHours[];
  note: string;
  isDemo: boolean;
}

/** A pickup spot or a farmers market, in the one shape the pickup pages use. */
export interface PickupPlace {
  key: string;
  slug: string;
  kind: 'market' | 'spot';
  name: string;
  town: string;
  communityId: CommunityId;
  detail: string;
  schedule: OpeningHours[];
  seasonNote: string;
  directions: string;
  website: string | null;
  farms: PlaceFarm[];
  isDemo: boolean;
  isConfirmed: boolean;
  miles: number | null;
}

const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** Lower-case and strip accents, so "helena" finds "Helena-West Helena". */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function placeMatches(place: PickupPlace, q: string): boolean {
  const term = fold(q.trim());
  if (!term) return true;
  return [place.name, place.town, place.detail].some((field) => fold(field).includes(term));
}

/**
 * Every place to collect food: confirmed spots first, then the rest nearest
 * first. `ready` is false until all three lists have loaded.
 */
export function usePickupPlaces(): { places: PickupPlace[]; ready: boolean } {
  const { community } = useSelectedCommunity();
  const milesFrom = useMilesFrom(community);
  const { data: spots } = usePublicPickupLocations();
  const { data: markets } = usePublicMarkets();
  const { data: farms } = usePublicFarms();

  const places = useMemo(() => {
    const atSpot = new Map<string, PlaceFarm[]>();
    const atMarket = new Map<string, PlaceFarm[]>();
    for (const farm of farms ?? []) {
      for (const o of farm.pickupOptions) {
        const entry: PlaceFarm = {
          slug: farm.slug, farmName: farm.farmName, town: farm.location.town, optionId: o.id,
          schedule: o.schedule, note: o.note, isDemo: farm.isDemo,
        };
        if (o.pickupLocationId) atSpot.set(o.pickupLocationId, [...(atSpot.get(o.pickupLocationId) ?? []), entry]);
        if (o.marketId) atMarket.set(o.marketId, [...(atMarket.get(o.marketId) ?? []), entry]);
      }
    }
    const list: PickupPlace[] = [
      ...(spots ?? []).map((s) => ({
        key: s.id, slug: s.slug, kind: 'spot' as const, name: s.name, town: s.town, communityId: s.communityId,
        detail: s.description, schedule: [], seasonNote: '', directions: mapsLink(s.point.lat, s.point.lng), website: null,
        farms: atSpot.get(s.id) ?? [], isDemo: s.isDemo, isConfirmed: s.isConfirmed, miles: milesFrom(s.communityId),
      })),
      ...(markets ?? []).map((m) => {
        // Farms linked to the market without a pickup option there still sell at it.
        const withOption = atMarket.get(m.id) ?? [];
        const linkedOnly: PlaceFarm[] = m.farms
          .filter((f) => !withOption.some((w) => w.slug === f.slug))
          .map((f) => ({ slug: f.slug, farmName: f.farmName, town: f.town, optionId: null, schedule: [], note: '', isDemo: m.isDemo }));
        return {
          key: m.id, slug: m.slug, kind: 'market' as const, name: m.name, town: m.town, communityId: m.communityId,
          detail: m.venue, schedule: m.schedule, seasonNote: m.seasonNote, directions: m.directionsUrl || mapsLink(m.point.lat, m.point.lng),
          website: m.website, farms: [...withOption, ...linkedOnly], isDemo: m.isDemo, isConfirmed: false, miles: milesFrom(m.communityId),
        };
      }),
    ];
    return list.sort(
      (a, b) =>
        Number(b.isConfirmed) - Number(a.isConfirmed) ||
        (a.miles ?? 9999) - (b.miles ?? 9999) ||
        a.name.localeCompare(b.name),
    );
  }, [spots, markets, farms, milesFrom]);

  return { places, ready: Boolean(spots && markets && farms) };
}
