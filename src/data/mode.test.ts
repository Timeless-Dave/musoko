import { describe, expect, it } from 'vitest';
import { chooseDataSource, hasDemoCookie } from './mode';

describe('chooseDataSource', () => {
  it('is live when Supabase is configured and the visitor did not choose the demo', () => {
    expect(chooseDataSource(true, null)).toBe('live');
    expect(chooseDataSource(true, 'theme=green')).toBe('live');
  });
  it('is the demo when the visitor opened /demo, configured or not', () => {
    expect(chooseDataSource(true, 'theme=green; musoko_demo=1')).toBe('demo');
    expect(chooseDataSource(false, 'musoko_demo=1')).toBe('demo');
  });
  it('falls back to local sample data with nothing configured', () => {
    expect(chooseDataSource(false, null)).toBe('local');
  });
  it('matches the cookie exactly', () => {
    expect(hasDemoCookie('musoko_demo=0')).toBe(false);
    expect(hasDemoCookie('not_musoko_demo=1')).toBe(false);
  });
});
