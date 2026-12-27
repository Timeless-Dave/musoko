import { describe, expect, it } from 'vitest';
import { parsePoint, toDirectoryFarm, toSettings } from './catalogue';

describe('parsePoint', () => {
  it('reads the hex EWKB PostgREST returns for a geography point', () => {
    // st_point(-90.590, 34.529)::geography, as the local stack returned it.
    const p = parsePoint('0101000020E6100000D9CEF753E3A556C0C1CAA145B6434140');
    expect(p.lng).toBeCloseTo(-90.5920, 3);
    expect(p.lat).toBeCloseTo(34.5290, 3);
  });
  it('reads GeoJSON', () => {
    expect(parsePoint({ type: 'Point', coordinates: [-91.2, 34.55] })).toEqual({ lat: 34.55, lng: -91.2 });
  });
  it('refuses anything else', () => {
    expect(() => parsePoint(null)).toThrow();
  });
});

describe('row mapping', () => {
  it('maps every setting', () => {
    const s = toSettings({
      availability_window_days: 14, coming_soon_horizon_months: 12, farmer_numbers_window_days: 30,
      inquiry_reminder_hours: 48, inquiry_auto_close_days: 14, outcome_prompt_days: 3,
      search_event_retention_days: 90, buyer_contact_retention_days: 30, minimum_sample_size: 5,
      search_term_max_length: 60, inquiry_rate_limit_per_hour: 5, inquiry_min_fill_seconds: 3,
      scheduled_jobs_interval_minutes: 5,
    });
    expect(Object.values(s).every((v) => typeof v === 'number' && !Number.isNaN(v))).toBe(true);
  });
  it('keeps directory arrays as arrays even when a column is null', () => {
    const d = toDirectoryFarm({ id: 'x', slug: 'x', offers: null, sources: ['https://a.example'], status: 'unclaimed' });
    expect(d.offers).toEqual([]);
    expect(d.sources).toEqual(['https://a.example']);
  });
});
