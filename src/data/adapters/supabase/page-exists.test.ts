import { describe, expect, it } from 'vitest';
import { viewsForPath } from './page-exists';

describe('viewsForPath', () => {
  it('checks a listed farm in public_farms', () => {
    expect(viewsForPath('/farmers/sunrise-acres')).toEqual({ slug: 'sunrise-acres', views: ['public_farms'] });
  });
  it('checks a directory farm in public_directory_farms', () => {
    expect(viewsForPath('/farmers/public/whitton-farms')).toEqual({
      slug: 'whitton-farms',
      views: ['public_directory_farms'],
    });
  });
  it('checks a pickup place in both spots and markets', () => {
    expect(viewsForPath('/pickup/delta-circle')).toEqual({
      slug: 'delta-circle',
      views: ['public_pickup_locations', 'public_markets'],
    });
  });
  it('decodes the slug', () => {
    expect(viewsForPath('/farmers/a%20b')?.slug).toBe('a b');
  });
  it('leaves every other page alone', () => {
    for (const p of ['/', '/farmers', '/farmers/public', '/pickup', '/food', '/farmers/a/b', '/inquiry/abc', '/farmers/%E0']) {
      expect(viewsForPath(p)).toBeNull();
    }
  });
});
