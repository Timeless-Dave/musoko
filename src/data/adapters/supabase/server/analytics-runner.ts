import 'server-only';
import { defaultSettings } from '@/config/settings';
import { matchProductType, scrubSearchTerms } from '@/domain/search';
import type { ProductType } from '@/domain/types';
import { newId } from '@/lib/ids';
import { GatewayError } from '../../../ports/errors';
import { toSettings } from '../catalogue';
import { serviceClient } from './clients';
import { load } from './farm-store';

/**
 * Anonymous counts on the live service: one row per search, and a daily count
 * per thing previewed. No session, account or device id is ever stored. Every
 * value is checked here, because anyone can call a server action.
 */
const KINDS = ['pickup_location', 'farmers_market', 'farm', 'product'] as const;
const SURFACES = ['map', 'list', 'card', 'profile', 'inquiry'] as const;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;

export async function runRecordSearch(input: unknown): Promise<void> {
  const i = (input ?? {}) as Record<string, unknown>;
  const filters = i.filters ?? {};
  if (typeof i.rawTerms !== 'string' || i.rawTerms.length > 500) return;
  if (typeof filters !== 'object' || Array.isArray(filters) || JSON.stringify(filters).length > 2000) return;
  if (!(i.communityId === null || isId(i.communityId))) return;
  if (!Number.isInteger(i.resultCount) || (i.resultCount as number) < 0 || (i.resultCount as number) > 100_000) return;

  const service = serviceClient();
  const [settingsRows, types] = await Promise.all([service.from('settings').select('*').limit(1), load(service, 'product_types')]);
  const settings = settingsRows.data?.[0] ? toSettings(settingsRows.data[0]) : defaultSettings;
  const terms = scrubSearchTerms(i.rawTerms, settings);
  const matched = matchProductType(terms, types as ProductType[]);
  const { error } = await service.from('search_events').insert({
    id: newId('search'),
    day: new Date().toISOString().slice(0, 10),
    terms,
    matched_product_type_id: matched?.id ?? null,
    filters,
    community_id: i.communityId,
    result_count: i.resultCount,
  });
  // A community id that is not real fails the foreign key: nothing is stored, nothing to tell.
  if (error && error.code !== '23503') throw new GatewayError('not_configured', 'Musoko could not count that search.');
}

export async function runRecordPreviewOpen(input: unknown): Promise<void> {
  const i = (input ?? {}) as Record<string, unknown>;
  const kind = KINDS.find((k) => k === i.targetKind);
  const surface = SURFACES.find((s) => s === i.surface);
  if (!kind || !surface || !isId(i.targetId)) throw new GatewayError('not_found', 'That place is not listed.');

  const service = serviceClient();
  // Only something buyers can see is counted.
  const listed =
    kind === 'farm'
      ? service.from('public_farms').select('id').eq('id', i.targetId).limit(1)
      : service
          .from(kind === 'product' ? 'products' : kind === 'farmers_market' ? 'farmers_markets' : 'pickup_locations')
          .select('id')
          .eq('id', i.targetId)
          .eq('moderation_status', 'visible')
          .limit(1);
  const { data } = await listed;
  if (!data?.length) throw new GatewayError('not_found', 'That place is not listed.');

  const { error } = await service.rpc('bump_preview_count', {
    p_day: new Date().toISOString().slice(0, 10),
    p_kind: kind,
    p_target: i.targetId,
    p_surface: surface,
  });
  if (error) throw new GatewayError('not_configured', 'Musoko could not count that.');
}
