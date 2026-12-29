import 'server-only';
import { createHash } from 'node:crypto';
import type { Coordinates, Database } from '@/domain/types';
import { parsePoint } from '../catalogue';

/**
 * Each table the server reads into a Database snapshot, and how one row maps
 * to and from the app's types. Column names are the migrations'; field names
 * are src/domain/types.ts. Server only: some of these tables are private.
 */
type Row = Record<string, unknown>;
type TableKey = keyof Database;

export interface TableMap<T> {
  table: string;
  /** Primary key columns, in the row's column names. */
  key: string[];
  /** Columns to select (geography columns are read as hex EWKB). */
  columns: string;
  fromRow(row: Row): T;
  toRow(value: T): Row;
}

const n = <T>(v: unknown) => (v ?? null) as T | null;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
/** The stored form of a private edit link's token. */
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
/** EWKT that PostgREST accepts for a geography column. */
export const ewkt = (p: Coordinates) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
const pointOrNull = (v: unknown) => (v === null || v === undefined ? null : parsePoint(v));

const map = <T>(m: TableMap<T>) => m;

export const TABLES = {
  regions: map<Database['regions'][number]>({
    table: 'regions', key: ['id'], columns: '*',
    fromRow: (r) => ({ id: r.id, slug: r.slug, name: r.name, state: r.state }) as never,
    toRow: (v) => ({ id: v.id, slug: v.slug, name: v.name, state: v.state }),
  }),
  communities: map<Database['communities'][number]>({
    table: 'communities', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({ id: r.id, regionId: r.region_id, slug: r.slug, name: r.name, county: r.county, kind: r.kind, centre: parsePoint(r.centre) }) as never,
    toRow: (v) => ({ id: v.id, region_id: v.regionId, slug: v.slug, name: v.name, county: v.county, kind: v.kind, centre: ewkt(v.centre) }),
  }),
  product_types: map<Database['product_types'][number]>({
    table: 'product_types', key: ['id'], columns: '*',
    fromRow: (r) => ({ id: r.id, slug: r.slug, name: r.name, category: r.category, comparisonUnit: r.comparison_unit }) as never,
    toRow: (v) => ({ id: v.id, slug: v.slug, name: v.name, category: v.category, comparison_unit: v.comparisonUnit }),
  }),
  users: map<Database['users'][number]>({
    table: 'users', key: ['id'], columns: '*',
    fromRow: (r) => ({ id: r.id, displayName: r.display_name, createdAt: r.created_at }) as never,
    toRow: (v) => ({ id: v.id, display_name: v.displayName, created_at: v.createdAt }),
  }),
  user_roles: map<Database['user_roles'][number]>({
    table: 'user_roles', key: ['user_id', 'role'], columns: '*',
    fromRow: (r) => ({ userId: r.user_id, role: r.role }) as never,
    toRow: (v) => ({ user_id: v.userId, role: v.role }),
  }),
  account_profiles: map<Database['account_profiles'][number]>({
    table: 'account_profiles', key: ['user_id'], columns: '*',
    fromRow: (r) =>
      ({
        userId: r.user_id, accountType: n(r.account_type), businessKind: n(r.business_kind), organizationName: n(r.organization_name),
        communityId: n(r.community_id), status: r.status, statusReason: n(r.status_reason), statusChangedAt: n(r.status_changed_at),
        onboardedAt: n(r.onboarded_at), createdAt: r.created_at,
      }) as never,
    toRow: (v) => ({
      user_id: v.userId, account_type: v.accountType, business_kind: v.businessKind, organization_name: v.organizationName,
      community_id: v.communityId, status: v.status, status_reason: v.statusReason, status_changed_at: v.statusChangedAt,
      onboarded_at: v.onboardedAt, created_at: v.createdAt,
    }),
  }),
  farmer_profiles: map<Database['farmer_profiles'][number]>({
    table: 'farmer_profiles', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, userId: n(r.user_id), slug: r.slug, farmName: r.farm_name, farmerName: r.farmer_name, intro: r.intro, story: r.story,
        photos: r.photos ?? [], regionId: r.region_id, communityId: r.community_id, createdBy: r.created_by, createdByRole: r.created_by_role,
        registrationStatus: r.registration_status, publicationStatus: r.publication_status, consentMethod: n(r.consent_method),
        consentDate: n(r.consent_date), consentRecordedBy: n(r.consent_recorded_by), farmerReviewedLatestChanges: r.farmer_reviewed_latest_changes,
        reviewMethod: n(r.review_method), reviewDate: n(r.review_date), reviewRecordedBy: n(r.review_recorded_by),
        openToWholesale: r.open_to_wholesale, showExactLocation: r.show_exact_location, showPhone: r.show_phone, showEmail: r.show_email,
        directoryFarmId: n(r.directory_farm_id), isDemo: r.is_demo, createdAt: r.created_at, updatedAt: r.updated_at,
      }) as never,
    toRow: (v) => ({
      id: v.id, user_id: v.userId, slug: v.slug, farm_name: v.farmName, farmer_name: v.farmerName, intro: v.intro, story: v.story,
      photos: v.photos, region_id: v.regionId, community_id: v.communityId, created_by: v.createdBy, created_by_role: v.createdByRole,
      registration_status: v.registrationStatus, publication_status: v.publicationStatus, consent_method: v.consentMethod,
      consent_date: v.consentDate, consent_recorded_by: v.consentRecordedBy, farmer_reviewed_latest_changes: v.farmerReviewedLatestChanges,
      review_method: v.reviewMethod, review_date: v.reviewDate, review_recorded_by: v.reviewRecordedBy,
      open_to_wholesale: v.openToWholesale, show_exact_location: v.showExactLocation, show_phone: v.showPhone, show_email: v.showEmail,
      directory_farm_id: v.directoryFarmId, is_demo: v.isDemo, created_at: v.createdAt, updated_at: v.updatedAt,
    }),
  }),
  farm_public_locations: map<Database['farm_public_locations'][number]>({
    table: 'farm_public_locations', key: ['farmer_profile_id'], columns: '*',
    fromRow: (r) =>
      ({ farmerProfileId: r.farmer_profile_id, communityId: r.community_id, town: r.town, county: r.county, coarsePoint: parsePoint(r.coarse_point) }) as never,
    toRow: (v) => ({
      farmer_profile_id: v.farmerProfileId, community_id: v.communityId, town: v.town, county: v.county, coarse_point: ewkt(v.coarsePoint),
    }),
  }),
  farm_private_locations: map<Database['farm_private_locations'][number]>({
    table: 'farm_private_locations', key: ['farmer_profile_id'], columns: '*',
    fromRow: (r) => ({ farmerProfileId: r.farmer_profile_id, streetAddress: r.street_address, exactPoint: pointOrNull(r.exact_point) }) as never,
    toRow: (v) => ({
      farmer_profile_id: v.farmerProfileId, street_address: v.streetAddress, exact_point: v.exactPoint ? ewkt(v.exactPoint) : null,
    }),
  }),
  farmer_private_contacts: map<Database['farmer_private_contacts'][number]>({
    table: 'farmer_private_contacts', key: ['farmer_profile_id'], columns: '*',
    fromRow: (r) => ({ farmerProfileId: r.farmer_profile_id, phone: n(r.phone), email: n(r.email) }) as never,
    toRow: (v) => ({ farmer_profile_id: v.farmerProfileId, phone: v.phone, email: v.email }),
  }),
  products: map<Database['products'][number]>({
    table: 'products', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, farmerProfileId: r.farmer_profile_id, productTypeId: r.product_type_id, title: r.title, description: r.description,
        photo: n(r.photo), priceCents: Number(r.price_cents), sellingUnit: r.selling_unit,
        unitSize: r.unit_size_amount === null ? null : { amount: Number(r.unit_size_amount), measure: r.unit_size_measure },
        normalizedUnitPriceCents: num(r.normalized_unit_price_cents), licenceSelfConfirmed: n(r.licence_self_confirmed),
        moderationStatus: r.moderation_status, isDemo: r.is_demo, createdAt: r.created_at, updatedAt: r.updated_at,
      }) as never,
    toRow: (v) => ({
      id: v.id, farmer_profile_id: v.farmerProfileId, product_type_id: v.productTypeId, title: v.title, description: v.description,
      photo: v.photo, price_cents: v.priceCents, selling_unit: v.sellingUnit,
      unit_size_amount: v.unitSize?.amount ?? null, unit_size_measure: v.unitSize?.measure ?? null,
      normalized_unit_price_cents: v.normalizedUnitPriceCents, licence_self_confirmed: v.licenceSelfConfirmed,
      moderation_status: v.moderationStatus, is_demo: v.isDemo, created_at: v.createdAt, updated_at: v.updatedAt,
    }),
  }),
  product_availability: map<Database['product_availability'][number]>({
    table: 'product_availability', key: ['product_id'], columns: '*',
    fromRow: (r) =>
      ({ productId: r.product_id, status: r.status, lastConfirmedAt: n(r.last_confirmed_at), expectedMonth: n(r.expected_month), updatedAt: r.updated_at }) as never,
    toRow: (v) => ({
      product_id: v.productId, status: v.status, last_confirmed_at: v.lastConfirmedAt, expected_month: v.expectedMonth, updated_at: v.updatedAt,
    }),
  }),
  product_availability_history: map<Database['product_availability_history'][number]>({
    table: 'product_availability_history', key: ['id'], columns: '*',
    fromRow: (r) => ({ id: r.id, productId: r.product_id, status: r.status, changedAt: r.changed_at, changedBy: n(r.changed_by) }) as never,
    toRow: (v) => ({ id: v.id, product_id: v.productId, status: v.status, changed_at: v.changedAt, changed_by: v.changedBy }),
  }),
  product_quantities: map<Database['product_quantities'][number]>({
    table: 'product_quantities', key: ['product_id'], columns: '*',
    fromRow: (r) =>
      ({ productId: r.product_id, amount: Number(r.amount), unit: r.unit, approximate: r.approximate, lastConfirmedAt: r.last_confirmed_at }) as never,
    toRow: (v) => ({ product_id: v.productId, amount: v.amount, unit: v.unit, approximate: v.approximate, last_confirmed_at: v.lastConfirmedAt }),
  }),
  farmers_markets: map<Database['farmers_markets'][number]>({
    table: 'farmers_markets', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, slug: r.slug, name: r.name, communityId: r.community_id, town: r.town, point: parsePoint(r.point), venue: r.venue,
        schedule: r.schedule ?? [], seasonNote: r.season_note, contactPhone: n(r.contact_phone), contactEmail: n(r.contact_email),
        directionsUrl: r.directions_url, moderationStatus: r.moderation_status, isDemo: r.is_demo, website: n(r.website), sources: r.sources ?? [],
      }) as never,
    // Only moderation is ever written (an administrator hides or shows a market); an upsert leaves every other column as it is.
    toRow: (v) => ({ id: v.id, moderation_status: v.moderationStatus }),
  }),
  farmer_market_links: map<Database['farmer_market_links'][number]>({
    table: 'farmer_market_links', key: ['farmer_profile_id', 'market_id'], columns: '*',
    fromRow: (r) => ({ farmerProfileId: r.farmer_profile_id, marketId: r.market_id }) as never,
    toRow: (v) => ({ farmer_profile_id: v.farmerProfileId, market_id: v.marketId }),
  }),
  pickup_locations: map<Database['pickup_locations'][number]>({
    table: 'pickup_locations', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, slug: r.slug, name: r.name, communityId: r.community_id, town: r.town, point: parsePoint(r.point),
        description: r.description, moderationStatus: r.moderation_status, isDemo: r.is_demo, isConfirmed: r.is_confirmed,
      }) as never,
    // Only moderation is ever written, as for markets.
    toRow: (v) => ({ id: v.id, moderation_status: v.moderationStatus }),
  }),
  farmer_pickup_options: map<Database['farmer_pickup_options'][number]>({
    table: 'farmer_pickup_options', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, farmerProfileId: r.farmer_profile_id, kind: r.kind, pickupLocationId: n(r.pickup_location_id),
        marketId: n(r.market_id), schedule: r.schedule ?? [], note: r.note,
      }) as never,
    toRow: (v) => ({
      id: v.id, farmer_profile_id: v.farmerProfileId, kind: v.kind, pickup_location_id: v.pickupLocationId,
      market_id: v.marketId, schedule: v.schedule, note: v.note,
    }),
  }),
  claims: map<Database['claims'][number]>({
    table: 'claims', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, farmerProfileId: r.farmer_profile_id, type: r.type, label: r.label, status: r.status, createdAt: r.created_at,
        verification:
          r.status === 'verified' ? { evidenceChecked: r.evidence_checked, verifiedOn: r.verified_on, verifiedBy: r.verified_by } : null,
      }) as never,
    toRow: (v) => ({
      id: v.id, farmer_profile_id: v.farmerProfileId, type: v.type, label: v.label, status: v.status, created_at: v.createdAt,
      evidence_checked: v.verification?.evidenceChecked ?? null, verified_on: v.verification?.verifiedOn ?? null,
      verified_by: v.verification?.verifiedBy ?? null,
    }),
  }),
  inquiries: map<Database['inquiries'][number]>({
    table: 'inquiries', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, statusToken: r.status_token, productId: n(r.product_id), productTypeId: n(r.product_type_id),
        farmerProfileId: r.farmer_profile_id, communityId: n(r.community_id), pickupOptionId: n(r.pickup_option_id),
        chosenOptionKind: n(r.chosen_option_kind), pickupLocationId: n(r.pickup_location_id), marketId: n(r.market_id),
        status: r.status,
        requestedQuantity:
          r.requested_quantity_amount === null ? null : { amount: Number(r.requested_quantity_amount), unit: r.requested_quantity_unit },
        replyChannel: r.reply_channel, createdAt: r.created_at, respondedAt: n(r.responded_at), reminderSentAt: n(r.reminder_sent_at),
        closedAt: n(r.closed_at), closedReason: n(r.closed_reason), buyerKind: r.buyer_kind, institutionId: n(r.institution_id),
        requestGroup: n(r.request_group),
      }) as never,
    toRow: (v) => ({
      id: v.id, status_token: v.statusToken, product_id: v.productId, product_type_id: v.productTypeId,
      farmer_profile_id: v.farmerProfileId, community_id: v.communityId, pickup_option_id: v.pickupOptionId,
      chosen_option_kind: v.chosenOptionKind, pickup_location_id: v.pickupLocationId, market_id: v.marketId, status: v.status,
      requested_quantity_amount: v.requestedQuantity?.amount ?? null, requested_quantity_unit: v.requestedQuantity?.unit ?? null,
      reply_channel: v.replyChannel, created_at: v.createdAt, responded_at: v.respondedAt, reminder_sent_at: v.reminderSentAt,
      closed_at: v.closedAt, closed_reason: v.closedReason, buyer_kind: v.buyerKind ?? 'household', institution_id: v.institutionId ?? null,
      request_group: v.requestGroup ?? null,
    }),
  }),
  aggregate_counts: map<Database['aggregate_counts'][number]>({
    table: 'aggregate_counts', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, metric: r.metric, periodStart: r.period_start, periodEnd: r.period_end, productTypeId: n(r.product_type_id),
        communityId: n(r.community_id), pickupLocationId: n(r.pickup_location_id), marketId: n(r.market_id), count: Number(r.count),
      }) as never,
    toRow: (v) => ({
      id: v.id, metric: v.metric, period_start: v.periodStart, period_end: v.periodEnd, product_type_id: v.productTypeId,
      community_id: v.communityId, pickup_location_id: v.pickupLocationId, market_id: v.marketId, count: v.count,
    }),
  }),
  support_tickets: map<Database['support_tickets'][number]>({
    table: 'support_tickets', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, reference: r.reference, userId: r.user_id, category: r.category, title: r.title, status: r.status, priority: r.priority,
        about: r.about_kind ? { kind: r.about_kind, id: r.about_id ?? '', label: r.about_label ?? '' } : null,
        createdAt: r.created_at, updatedAt: r.updated_at, resolvedAt: n(r.resolved_at),
      }) as never,
    toRow: (v) => ({
      id: v.id, reference: v.reference, user_id: v.userId, category: v.category, title: v.title, status: v.status, priority: v.priority,
      about_kind: v.about?.kind ?? null, about_id: v.about?.id ?? null, about_label: v.about?.label ?? null,
      created_at: v.createdAt, updated_at: v.updatedAt, resolved_at: v.resolvedAt,
    }),
  }),
  ticket_messages: map<Database['ticket_messages'][number]>({
    table: 'ticket_messages', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({ id: r.id, ticketId: r.ticket_id, authorId: r.author_id, from: r.from, body: r.body ?? '', statusChange: n(r.status_change), createdAt: r.created_at }) as never,
    toRow: (v) => ({
      id: v.id, ticket_id: v.ticketId, author_id: v.authorId, from: v.from, body: v.body, status_change: v.statusChange, created_at: v.createdAt,
    }),
  }),
  inbox_messages: map<Database['inbox_messages'][number]>({
    table: 'inbox_messages', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, userId: r.user_id, kind: r.kind, ticketId: n(r.ticket_id), ticketReference: n(r.ticket_reference),
        ticketTitle: n(r.ticket_title), status: n(r.status), excerpt: n(r.excerpt), createdAt: r.created_at, readAt: n(r.read_at),
      }) as never,
    toRow: (v) => ({
      id: v.id, user_id: v.userId, kind: v.kind, ticket_id: v.ticketId, ticket_reference: v.ticketReference,
      ticket_title: v.ticketTitle, status: v.status, excerpt: v.excerpt, created_at: v.createdAt, read_at: v.readAt,
    }),
  }),
  // PRIVATE: the buyer's name, phone, email and message. Server only, never sent to a browser except the farmer's own inbox.
  inquiry_buyer_contacts: map<Database['inquiry_buyer_contacts'][number]>({
    table: 'inquiry_buyer_contacts', key: ['inquiry_id'], columns: '*',
    fromRow: (r) =>
      ({ inquiryId: r.inquiry_id, name: r.name, phone: n(r.phone), email: n(r.email), message: r.message ?? '', organisation: n(r.organisation) }) as never,
    toRow: (v) => ({
      inquiry_id: v.inquiryId, name: v.name, phone: v.phone, email: v.email, message: v.message, organisation: v.organisation ?? null,
    }),
  }),
  inquiry_replies: map<Database['inquiry_replies'][number]>({
    table: 'inquiry_replies', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({ id: r.id, inquiryId: r.inquiry_id, kind: r.kind, message: n(r.message), phoneShared: Boolean(r.phone_shared), createdAt: r.created_at }) as never,
    toRow: (v) => ({
      id: v.id, inquiry_id: v.inquiryId, kind: v.kind, message: v.message, phone_shared: v.phoneShared, created_at: v.createdAt,
    }),
  }),
  inquiry_folders: map<Database['inquiry_folders'][number]>({
    table: 'inquiry_folders', key: ['inquiry_id'], columns: '*',
    fromRow: (r) => ({ inquiryId: r.inquiry_id, folder: r.folder, updatedAt: r.updated_at }) as never,
    toRow: (v) => ({ inquiry_id: v.inquiryId, folder: v.folder, updated_at: v.updatedAt }),
  }),
  inquiry_outcomes: map<Database['inquiry_outcomes'][number]>({
    table: 'inquiry_outcomes', key: ['inquiry_id'], columns: '*',
    fromRow: (r) => ({ inquiryId: r.inquiry_id, outcome: r.outcome, recordedAt: r.recorded_at }) as never,
    toRow: (v) => ({ inquiry_id: v.inquiryId, outcome: v.outcome, recorded_at: v.recordedAt }),
  }),
  search_events: map<Database['search_events'][number]>({
    table: 'search_events', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, day: r.day, terms: r.terms, matchedProductTypeId: n(r.matched_product_type_id), filters: r.filters ?? {},
        communityId: n(r.community_id), resultCount: Number(r.result_count),
      }) as never,
    toRow: (v) => ({
      id: v.id, day: v.day, terms: v.terms, matched_product_type_id: v.matchedProductTypeId, filters: v.filters,
      community_id: v.communityId, result_count: v.resultCount,
    }),
  }),
  preview_events: map<Database['preview_events'][number]>({
    table: 'preview_events', key: ['id'], columns: '*',
    fromRow: (r) => ({ id: r.id, day: r.day, targetKind: r.target_kind, targetId: r.target_id, surface: r.surface, count: Number(r.count) }) as never,
    toRow: (v) => ({ id: v.id, day: v.day, target_kind: v.targetKind, target_id: v.targetId, surface: v.surface, count: v.count }),
  }),
  institutions: map<Database['institutions'][number]>({
    table: 'institutions', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, slug: r.slug, name: r.name, kind: r.kind, communityId: r.community_id, about: r.about, receivingNote: r.receiving_note,
        showName: r.show_name, editToken: '', isDemo: r.is_demo, createdAt: r.created_at, updatedAt: r.updated_at,
      }) as never,
    // The edit link's token is stored only as a hash. A row read back has no token, so writing it leaves the hash as it is.
    toRow: (v) => ({
      id: v.id, slug: v.slug, name: v.name, kind: v.kind, community_id: v.communityId, about: v.about, receiving_note: v.receivingNote,
      show_name: v.showName, is_demo: v.isDemo, created_at: v.createdAt, updated_at: v.updatedAt,
      ...(v.editToken ? { edit_token_hash: tokenHash(v.editToken) } : {}),
    }),
  }),
  institution_needs: map<Database['institution_needs'][number]>({
    table: 'institution_needs', key: ['id'], columns: '*',
    fromRow: (r) =>
      ({
        id: r.id, institutionId: r.institution_id, productTypeId: r.product_type_id, amount: Number(r.amount), cadence: r.cadence,
        startMonth: r.start_month, endMonth: r.end_month, note: r.note, createdAt: r.created_at,
      }) as never,
    toRow: (v) => ({
      id: v.id, institution_id: v.institutionId, product_type_id: v.productTypeId, amount: v.amount, cadence: v.cadence,
      start_month: v.startMonth, end_month: v.endMonth, note: v.note, created_at: v.createdAt,
    }),
  }),
  // PRIVATE: who to call at the organisation.
  institution_contacts: map<Database['institution_contacts'][number]>({
    table: 'institution_contacts', key: ['institution_id'], columns: '*',
    fromRow: (r) => ({ institutionId: r.institution_id, contactName: r.contact_name, phone: n(r.phone), email: n(r.email) }) as never,
    toRow: (v) => ({ institution_id: v.institutionId, contact_name: v.contactName, phone: v.phone, email: v.email }),
  }),
} satisfies Partial<{ [K in TableKey]: TableMap<Database[K] extends (infer U)[] ? U : never> }>;

export type MappedTable = keyof typeof TABLES;

/** A row's identity, for diffing. */
export function keyOf(table: MappedTable, row: Row): string {
  return TABLES[table].key.map((k) => String(row[k])).join('|');
}
