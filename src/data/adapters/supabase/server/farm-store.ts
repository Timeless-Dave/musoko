import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { defaultSettings } from '@/config/settings';
import type { Database, FarmerProfileId, UserId } from '@/domain/types';
import { GatewayError } from '../../../ports/errors';
import { toSettings } from '../catalogue';
import { keyOf, TABLES, type MappedTable } from './tables';

type Row = Record<string, unknown>;

/** Tables a farmer's own actions may change, and how a row is tied to the farm. */
const WRITABLE: Partial<Record<MappedTable, 'farm' | 'farm_id' | 'product' | 'inquiry' | 'farm_owner' | 'self' | 'service'>> = {
  farmer_profiles: 'farm_id',
  farm_public_locations: 'farm',
  farm_private_locations: 'farm',
  farmer_private_contacts: 'farm',
  claims: 'farm',
  farmer_pickup_options: 'farm',
  farmer_market_links: 'farm',
  products: 'farm',
  product_availability: 'product',
  product_availability_history: 'product',
  product_quantities: 'product',
  inquiries: 'farm',
  // Tied to an inquiry sent to the farm.
  inquiry_buyer_contacts: 'inquiry',
  inquiry_replies: 'inquiry',
  inquiry_outcomes: 'inquiry',
  inquiry_folders: 'inquiry',
  // A notice to the farm's own account (a new inquiry, a reminder).
  inbox_messages: 'farm_owner',
  // The scheduled job only (rolling raw searches up into counts).
  search_events: 'service',
  aggregate_counts: 'service',
  preview_events: 'service',
  // The support desk only (an administrator answers a report).
  // An organisation's own profile, through its private link (the runner keeps it to that one organisation).
  institutions: 'service',
  institution_contacts: 'service',
  institution_needs: 'service',
  support_tickets: 'service',
  ticket_messages: 'service',
  // An administrator's moderation only (the rows hold nothing but the moderation status when written).
  farmers_markets: 'service',
  pickup_locations: 'service',
  // Registration only: the account becomes a farmer's.
  user_roles: 'self',
  account_profiles: 'self',
};

/** Children before parents on delete, parents before children on write. */
const WRITE_ORDER: MappedTable[] = [
  'account_profiles',
  'user_roles',
  'farmer_profiles',
  'farm_public_locations',
  'farm_private_locations',
  'farmer_private_contacts',
  'claims',
  'farmer_pickup_options',
  'farmer_market_links',
  'products',
  'product_availability',
  'product_availability_history',
  'product_quantities',
  'inquiries',
  'inquiry_buyer_contacts',
  'inquiry_replies',
  'inquiry_outcomes',
  'inquiry_folders',
  'inbox_messages',
  'search_events',
  'aggregate_counts',
  'preview_events',
  'institutions',
  'institution_contacts',
  'institution_needs',
  'support_tickets',
  'ticket_messages',
  'farmers_markets',
  'pickup_locations',
];

const EMPTY: Database = {
  regions: [], communities: [], users: [], user_roles: [], account_profiles: [], user_credentials: [],
  support_tickets: [], ticket_messages: [], inbox_messages: [], farmer_profiles: [], farm_public_locations: [],
  farm_private_locations: [], farmer_private_contacts: [], product_types: [], products: [], product_availability: [],
  product_availability_history: [], product_quantities: [], farmers_markets: [], farmer_market_links: [],
  pickup_locations: [], farmer_pickup_options: [], inquiries: [], inquiry_buyer_contacts: [], inquiry_replies: [],
  inquiry_outcomes: [], inquiry_folders: [], claims: [], directory_farms: [], institutions: [], institution_contacts: [],
  institution_needs: [], search_events: [], preview_events: [], aggregate_counts: [], settings: defaultSettings,
};

/** One column equal to a value, or in a list. Enough for every read here. */
export type Filter = { eq: [string, string] } | { in: [string, string[]] };

async function rows(db: SupabaseClient, table: MappedTable, filter?: Filter): Promise<Row[]> {
  const base = db.from(TABLES[table].table).select(TABLES[table].columns);
  const query = !filter ? base : 'eq' in filter ? base.eq(...filter.eq) : base.in(filter.in[0], filter.in[1].length ? filter.in[1] : ['__none__']);
  const { data, error } = await query;
  if (error) throw new GatewayError('not_configured', `Musoko could not read ${table}. Try again.`);
  return (data ?? []) as unknown as Row[];
}

export const load = async <T extends MappedTable>(db: SupabaseClient, table: T, filter?: Filter) =>
  (await rows(db, table, filter)).map((r) => TABLES[table].fromRow(r)) as unknown as Database[T];

export interface FarmSnapshot {
  db: Database;
  /** `admin` holds every farm's private rows and every user's name; `farm` holds one account's. */
  scope?: 'farm' | 'admin';
  userId: UserId;
  farmId: FarmerProfileId | null;
}

/**
 * Everything a farmer's own actions read: shared reference data, every farm's
 * public facts (for the price guide and planning), and this account's private
 * rows. Never sent to the browser as is; only the rules' outputs are.
 */
export async function loadFarmSnapshot(db: SupabaseClient, userId: UserId, scope: 'farm' | 'admin' = 'farm'): Promise<FarmSnapshot> {
  const own = await rows(db, 'farmer_profiles', { eq: ['user_id', userId] });
  const farmId = (own[0]?.id as FarmerProfileId | undefined) ?? null;
  const admin = scope === 'admin';
  const ownFarm: Filter = { eq: ['farmer_profile_id', farmId ?? '__none__'] };
  // An administrator reads every farm's private rows (they run the service), but no buyer's inquiry.
  const byFarm: Filter | undefined = admin ? undefined : ownFarm;
  const byUser = (column: string): Filter => ({ eq: [column, userId] });

  const [
    regions, communities, productTypes, settingsRows, markets, pickups, users, roles, accounts,
    farms, publicLocations, privateLocations, contacts, products, availability, quantities, claims,
    options, links, inquiries, searchEvents, previewEvents, institutions, needs,
  ] = await Promise.all([
    load(db, 'regions'),
    load(db, 'communities'),
    load(db, 'product_types'),
    db.from('settings').select('*').limit(1),
    load(db, 'farmers_markets'),
    load(db, 'pickup_locations'),
    load(db, 'users', admin ? undefined : byUser('id')),
    load(db, 'user_roles', byUser('user_id')),
    load(db, 'account_profiles', byUser('user_id')),
    load(db, 'farmer_profiles'),
    load(db, 'farm_public_locations'),
    load(db, 'farm_private_locations', byFarm),
    load(db, 'farmer_private_contacts', byFarm),
    load(db, 'products'),
    load(db, 'product_availability'),
    load(db, 'product_quantities'),
    load(db, 'claims', byFarm),
    load(db, 'farmer_pickup_options', byFarm),
    load(db, 'farmer_market_links', byFarm),
    load(db, 'inquiries', admin ? { eq: ['farmer_profile_id', '__none__'] } : ownFarm),
    load(db, 'search_events'),
    load(db, 'preview_events'),
    load(db, 'institutions'),
    load(db, 'institution_needs'),
  ]);
  const ownProductIds = products.filter((p) => p.farmerProfileId === farmId).map((p) => p.id as string);
  const [history, outcomes] = await Promise.all([
    load(db, 'product_availability_history', { in: ['product_id', ownProductIds] }),
    load(db, 'inquiry_outcomes', { in: ['inquiry_id', inquiries.map((i) => i.id as string)] }),
  ]);
  if (settingsRows.error) throw new GatewayError('not_configured', 'Musoko could not read its settings. Try again.');

  return {
    userId,
    farmId,
    scope,
    db: {
      ...EMPTY,
      regions, communities, product_types: productTypes,
      settings: settingsRows.data?.[0] ? toSettings(settingsRows.data[0] as Row) : defaultSettings,
      farmers_markets: markets, pickup_locations: pickups, users, user_roles: roles, account_profiles: accounts,
      farmer_profiles: farms, farm_public_locations: publicLocations, farm_private_locations: privateLocations,
      farmer_private_contacts: contacts, products, product_availability: availability, product_quantities: quantities,
      product_availability_history: history, claims, farmer_pickup_options: options, farmer_market_links: links,
      inquiries, inquiry_outcomes: outcomes, search_events: searchEvents, preview_events: previewEvents,
      institutions, institution_needs: needs,
    },
  };
}

interface TableChange {
  table: MappedTable;
  upserts: Row[];
  deletes: Row[];
}

const isReadOnly = (table: MappedTable) => !(table in WRITABLE);

function toRows(table: MappedTable, values: unknown[]): Row[] {
  return values.map((v) => (TABLES[table].toRow as (x: unknown) => Row)(v));
}

/** The per-table writes from `before` to `after`, refused if any touches another farm or account. */
export function plannedWrites(
  snapshot: FarmSnapshot,
  after: Database,
  farmId: FarmerProfileId | null,
  /**
   * `allowAccount`: registration may change the caller's own role and account.
   * `tables`: the only tables this caller may change.
   * `service`: the scheduled job, which works across every farm; it still keeps to `tables`.
   */
  options: { allowAccount: boolean; tables?: readonly MappedTable[]; service?: boolean },
): TableChange[] {
  const before = snapshot.db;
  const changes: TableChange[] = [];
  const farmOwner = before.farmer_profiles.find((f) => f.id === farmId)?.userId ?? null;
  const ownInquiries = new Set(
    [...before.inquiries, ...after.inquiries].filter((i) => i.farmerProfileId === farmId).map((i) => i.id as string),
  );
  const ownProducts = new Set(
    [...before.products, ...after.products].filter((p) => p.farmerProfileId === farmId).map((p) => p.id as string),
  );

  for (const table of Object.keys(TABLES) as MappedTable[]) {
    if (before[table] === after[table]) continue;
    if (
      isReadOnly(table) ||
      (WRITABLE[table] === 'self' && !options.allowAccount) ||
      (WRITABLE[table] === 'service' && !options.service) ||
      (options.tables && !options.tables.includes(table))
    ) {
      throw new GatewayError('forbidden', `This action tried to change ${table}.`);
    }
    const beforeRows = new Map(toRows(table, before[table] as unknown[]).map((r) => [keyOf(table, r), r]));
    const afterRows = new Map(toRows(table, after[table] as unknown[]).map((r) => [keyOf(table, r), r]));
    const upserts = [...afterRows].filter(([k, r]) => JSON.stringify(beforeRows.get(k)) !== JSON.stringify(r)).map(([, r]) => r);
    const deletes = [...beforeRows].filter(([k]) => !afterRows.has(k)).map(([, r]) => r);
    if (upserts.length === 0 && deletes.length === 0) continue;

    const owned = (r: Row) => {
      switch (WRITABLE[table]) {
        case 'farm_id':
          return r.id === farmId;
        case 'farm':
          return r.farmer_profile_id === farmId;
        case 'product':
          return ownProducts.has(r.product_id as string);
        case 'inquiry':
          return ownInquiries.has(r.inquiry_id as string);
        case 'farm_owner':
          return farmOwner !== null && r.user_id === farmOwner;
        case 'self':
          return r.user_id === snapshot.userId;
        default:
          return false;
      }
    };
    if (options.service) {
      changes.push({ table, upserts, deletes });
      continue;
    }
    if (farmId === null && WRITABLE[table] !== 'self' && table !== 'farmer_profiles') {
      // Before a farm exists only registration writes; it sets farmId first.
      throw new GatewayError('forbidden', 'There is no farm on this account.');
    }
    if (![...upserts, ...deletes].every(owned)) {
      throw new GatewayError('forbidden', 'That change reaches beyond your own farm.');
    }
    changes.push({ table, upserts, deletes });
  }
  return changes;
}

/** Applies planned writes: deletes children first, then upserts parents first. */
export type { TableChange };

export async function applyWrites(db: SupabaseClient, changes: TableChange[]): Promise<void> {
  const byTable = new Map(changes.map((c) => [c.table, c]));
  for (const table of [...WRITE_ORDER].reverse()) {
    const change = byTable.get(table);
    if (!change || change.deletes.length === 0) continue;
    const keys = TABLES[table].key;
    for (const row of change.deletes) {
      let query = db.from(TABLES[table].table).delete();
      for (const k of keys) query = query.eq(k, row[k] as string);
      const { error } = await query;
      if (error) throw new GatewayError('not_configured', 'Musoko could not save that change. Try again.');
    }
  }
  for (const table of WRITE_ORDER) {
    const change = byTable.get(table);
    if (!change || change.upserts.length === 0) continue;
    const { error } = await db.from(TABLES[table].table).upsert(change.upserts, { onConflict: TABLES[table].key.join(',') });
    if (error) {
      console.error('[musoko] write failed', table, error.code, error.message);
      throw new GatewayError('not_configured', 'Musoko could not save that change. Try again.');
    }
  }
}
