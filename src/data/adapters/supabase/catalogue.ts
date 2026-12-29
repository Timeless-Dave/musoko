import { compareByAvailability, effectiveStatus } from '@/domain/availability';
import { normalizedUnitPrice } from '@/domain/units';
import type {
  Community,
  DirectoryFarm,
  OpeningHours,
  ProductType,
  PublicClaim,
  PublicFarm,
  PublicFarmSummary,
  PublicMarket,
  PublicPickupLocation,
  PublicPickupOption,
  PublicProduct,
  Region,
  Settings,
} from '@/domain/types';
import type { DataGateway } from '../../ports/gateway';
import { must, supabase } from './client';

/* Rows exactly as the public_* views return them. Snake case, nothing private. */
type Row = Record<string, unknown>;
const str = (v: unknown) => v as string;
const strOrNull = (v: unknown) => (v ?? null) as string | null;
const num = (v: unknown) => Number(v);
const arr = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);

async function select(view: string, columns = '*', order?: string): Promise<Row[]> {
  const db = await supabase();
  let query = db.from(view).select(columns);
  if (order) query = query.order(order);
  return must(await query) as unknown as Row[];
}

export function toSettings(r: Row): Settings {
  return {
    availabilityWindowDays: num(r.availability_window_days),
    comingSoonHorizonMonths: num(r.coming_soon_horizon_months),
    farmerNumbersWindowDays: num(r.farmer_numbers_window_days),
    inquiryReminderHours: num(r.inquiry_reminder_hours),
    inquiryAutoCloseDays: num(r.inquiry_auto_close_days),
    outcomePromptDays: num(r.outcome_prompt_days),
    searchEventRetentionDays: num(r.search_event_retention_days),
    buyerContactRetentionDays: num(r.buyer_contact_retention_days),
    minimumSampleSize: num(r.minimum_sample_size),
    searchTermMaxLength: num(r.search_term_max_length),
    inquiryRateLimitPerHour: num(r.inquiry_rate_limit_per_hour),
    inquiryMinFillSeconds: num(r.inquiry_min_fill_seconds),
    scheduledJobsIntervalMinutes: num(r.scheduled_jobs_interval_minutes),
  };
}

const toProductType = (r: Row): ProductType => ({
  id: str(r.id) as ProductType['id'],
  slug: str(r.slug),
  name: str(r.name),
  category: str(r.category) as ProductType['category'],
  comparisonUnit: str(r.comparison_unit) as ProductType['comparisonUnit'],
});

const point = (r: Row) => ({ lat: num(r.lat), lng: num(r.lng) });

export function toDirectoryFarm(r: Row): DirectoryFarm {
  return {
    id: str(r.id) as DirectoryFarm['id'],
    slug: str(r.slug),
    farmName: str(r.farm_name),
    communityId: str(r.community_id) as DirectoryFarm['communityId'],
    town: str(r.town),
    county: str(r.county),
    summary: str(r.summary),
    offers: arr(r.offers),
    categories: arr(r.categories),
    howToBuy: arr(r.how_to_buy),
    deliveryTowns: arr(r.delivery_towns),
    season: strOrNull(r.season),
    website: strOrNull(r.website),
    social: arr(r.social),
    acceptsSnap: (r.accepts_snap ?? null) as boolean | null,
    sources: arr(r.sources),
    checkedOn: str(r.checked_on) as DirectoryFarm['checkedOn'],
    status: str(r.status) as DirectoryFarm['status'],
  };
}

const toPickupOption = (r: Row): PublicPickupOption => ({
  id: str(r.id) as PublicPickupOption['id'],
  kind: str(r.kind) as PublicPickupOption['kind'],
  name: strOrNull(r.name),
  town: strOrNull(r.town),
  pickupLocationId: strOrNull(r.pickup_location_id) as PublicPickupOption['pickupLocationId'],
  marketId: strOrNull(r.market_id) as PublicPickupOption['marketId'],
  schedule: arr<OpeningHours>(r.schedule),
  note: str(r.note ?? ''),
});

const toClaim = (r: Row): PublicClaim => ({
  id: str(r.id) as PublicClaim['id'],
  type: str(r.type) as PublicClaim['type'],
  label: str(r.label),
  status: str(r.status) as PublicClaim['status'],
  verifiedOn: strOrNull(r.verified_on) as PublicClaim['verifiedOn'],
});

const groupBy = <T>(rows: Row[], key: string, map: (r: Row) => T) => {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = str(r[key]);
    out.set(k, [...(out.get(k) ?? []), map(r)]);
  }
  return out;
};

/** Farms with their claims, pickup options and markets, from the public views only. */
async function publicFarms(): Promise<PublicFarm[]> {
  const [farms, claims, options, links] = await Promise.all([
    select('public_farms'),
    select('public_claims'),
    select('public_pickup_options'),
    select('public_farm_markets'),
  ]);
  const claimsBy = groupBy(claims, 'farmer_profile_id', toClaim);
  const optionsBy = groupBy(options, 'farmer_profile_id', toPickupOption);
  const marketsBy = groupBy(links, 'farmer_profile_id', (r) => str(r.market_id) as PublicFarm['marketIds'][number]);
  return farms.map((r) => ({
    id: str(r.id) as PublicFarm['id'],
    slug: str(r.slug),
    farmName: str(r.farm_name),
    farmerName: str(r.farmer_name),
    intro: str(r.intro),
    story: str(r.story),
    photos: arr(r.photos),
    location: {
      communityId: str(r.community_id) as PublicFarm['location']['communityId'],
      town: str(r.town),
      county: str(r.county),
      point: point(r),
      precision: str(r.location_precision) as PublicFarm['location']['precision'],
    },
    contact: { phone: strOrNull(r.phone), email: strOrNull(r.email) },
    openToWholesale: Boolean(r.open_to_wholesale),
    claims: claimsBy.get(str(r.id)) ?? [],
    pickupOptions: optionsBy.get(str(r.id)) ?? [],
    marketIds: marketsBy.get(str(r.id)) ?? [],
    directorySlug: strOrNull(r.directory_slug),
    isDemo: Boolean(r.is_demo),
  }));
}

const summary = (f: PublicFarm): PublicFarmSummary => ({
  id: f.id,
  slug: f.slug,
  farmName: f.farmName,
  town: f.location.town,
  communityId: f.location.communityId,
});

export function createLiveCatalogue(now: () => Date): Pick<
  DataGateway,
  | 'getSettings'
  | 'listRegions'
  | 'listCommunities'
  | 'listProductTypes'
  | 'listPublicFarms'
  | 'getPublicFarmBySlug'
  | 'listPublicProducts'
  | 'listPublicMarkets'
  | 'listPublicPickupLocations'
  | 'listDirectoryFarms'
  | 'getDirectoryFarmBySlug'
> {
  const getSettings = async () => toSettings((await select('settings'))[0]!);

  return {
    getSettings,
    async listRegions() {
      return (await select('regions', '*', 'name')).map(
        (r): Region => ({ id: str(r.id) as Region['id'], slug: str(r.slug), name: str(r.name), state: str(r.state) }),
      );
    },
    async listCommunities() {
      // The centre is a PostGIS point; read it as plain numbers.
      const rows = await select('communities', 'id, region_id, slug, name, county, kind, centre', 'name');
      return rows.map(
        (r): Community => ({
          id: str(r.id) as Community['id'],
          regionId: str(r.region_id) as Community['regionId'],
          slug: str(r.slug),
          name: str(r.name),
          county: str(r.county),
          kind: str(r.kind) as Community['kind'],
          centre: parsePoint(r.centre),
        }),
      );
    },
    async listProductTypes() {
      return (await select('product_types', '*', 'name')).map(toProductType);
    },
    listPublicFarms: publicFarms,
    async getPublicFarmBySlug(slug) {
      return (await publicFarms()).find((f) => f.slug === slug) ?? null;
    },
    async listPublicProducts() {
      const [rows, farms, types, settings] = await Promise.all([
        select('public_products'),
        publicFarms(),
        select('product_types'),
        getSettings(),
      ]);
      const farmById = new Map(farms.map((f) => [f.id as string, f]));
      const typeById = new Map(types.map((t) => [str(t.id), toProductType(t)]));
      const at = now();
      return rows
        .map((r): PublicProduct | null => {
          const farm = farmById.get(str(r.farmer_profile_id));
          const productType = typeById.get(str(r.product_type_id));
          if (!farm || !productType) return null;
          const unitSize =
            r.unit_size_amount === null || r.unit_size_amount === undefined
              ? null
              : { amount: num(r.unit_size_amount), measure: str(r.unit_size_measure) as ProductType['comparisonUnit'] };
          const priceCents = num(r.price_cents);
          return {
            id: str(r.id) as PublicProduct['id'],
            farm: summary(farm),
            productType,
            title: str(r.title),
            description: str(r.description),
            photo: (r.photo ?? null) as PublicProduct['photo'],
            priceCents,
            sellingUnit: str(r.selling_unit) as PublicProduct['sellingUnit'],
            unitSize,
            normalizedUnitPrice: normalizedUnitPrice({ priceCents, unitSize }, productType),
            availability: {
              status: effectiveStatus(
                {
                  status: str(r.availability_status) as PublicProduct['availability']['status'],
                  lastConfirmedAt: strOrNull(r.availability_last_confirmed_at),
                  expectedMonth: strOrNull(r.availability_expected_month) as PublicProduct['availability']['expectedMonth'],
                },
                at,
                settings,
              ),
              lastConfirmedAt: strOrNull(r.availability_last_confirmed_at),
              expectedMonth: strOrNull(r.availability_expected_month) as PublicProduct['availability']['expectedMonth'],
              updatedAt: str(r.availability_updated_at),
            },
            quantity:
              r.quantity_amount === null || r.quantity_amount === undefined
                ? null
                : {
                    amount: num(r.quantity_amount),
                    unit: str(r.quantity_unit) as PublicProduct['sellingUnit'],
                    approximate: Boolean(r.quantity_approximate),
                    lastConfirmedAt: str(r.quantity_last_confirmed_at),
                  },
            licenceSelfConfirmed: (r.licence_self_confirmed ?? null) as boolean | null,
            pickupOptions: farm.pickupOptions,
            isDemo: Boolean(r.is_demo),
          };
        })
        .filter((p): p is PublicProduct => p !== null)
        .sort(
          (a, b) =>
            compareByAvailability(a.availability.status, b.availability.status) ||
            Date.parse(b.availability.updatedAt) - Date.parse(a.availability.updatedAt),
        );
    },
    async listPublicMarkets() {
      const [rows, farms] = await Promise.all([select('public_markets', '*', 'name'), publicFarms()]);
      return rows.map(
        (r): PublicMarket => ({
          id: str(r.id) as PublicMarket['id'],
          slug: str(r.slug),
          name: str(r.name),
          communityId: str(r.community_id) as PublicMarket['communityId'],
          town: str(r.town),
          point: point(r),
          venue: str(r.venue),
          schedule: arr<OpeningHours>(r.schedule),
          seasonNote: str(r.season_note),
          contactPhone: strOrNull(r.contact_phone),
          contactEmail: strOrNull(r.contact_email),
          directionsUrl: str(r.directions_url),
          farms: farms.filter((f) => f.marketIds.includes(str(r.id) as PublicMarket['id'])).map(summary),
          isDemo: Boolean(r.is_demo),
          website: strOrNull(r.website),
          sources: arr(r.sources),
        }),
      );
    },
    async listPublicPickupLocations() {
      return (await select('public_pickup_locations', '*', 'name')).map(
        (r): PublicPickupLocation => ({
          id: str(r.id) as PublicPickupLocation['id'],
          slug: str(r.slug),
          name: str(r.name),
          communityId: str(r.community_id) as PublicPickupLocation['communityId'],
          town: str(r.town),
          point: point(r),
          description: str(r.description),
          isDemo: Boolean(r.is_demo),
          isConfirmed: Boolean(r.is_confirmed),
        }),
      );
    },
    async listDirectoryFarms() {
      return (await select('public_directory_farms', '*', 'farm_name')).map(toDirectoryFarm);
    },
    async getDirectoryFarmBySlug(slug) {
      const db = await supabase();
      const r = await db.from('public_directory_farms').select('*').eq('slug', slug).maybeSingle();
      if (r.error) must(r);
      return r.data ? toDirectoryFarm(r.data as Row) : null;
    },
  };
}

/**
 * PostgREST returns a geography column as GeoJSON or as hex EWKB depending on
 * the version. Both are handled; anything else is a bug worth seeing.
 */
export function parsePoint(v: unknown): { lat: number; lng: number } {
  if (v && typeof v === 'object' && 'coordinates' in v) {
    const [lng, lat] = (v as { coordinates: [number, number] }).coordinates;
    return { lat, lng };
  }
  if (typeof v === 'string' && /^[0-9a-f]+$/i.test(v)) {
    // Little-endian EWKB point with SRID: 1 + 4 + 4 bytes of header, then x, y.
    const bytes = new Uint8Array(v.match(/../g)!.map((h) => parseInt(h, 16)));
    const view = new DataView(bytes.buffer);
    const little = bytes[0] === 1;
    const type = view.getUint32(1, little);
    const offset = type & 0x20000000 ? 9 : 5;
    return { lng: view.getFloat64(offset, little), lat: view.getFloat64(offset + 8, little) };
  }
  throw new Error('Unexpected point format from Supabase.');
}
