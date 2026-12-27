import { describe, expect, it } from 'vitest';
import { readEnv } from './env';

describe('readEnv', () => {
  it('runs unconfigured (the demo) with no values', () => {
    expect(readEnv({})).toEqual({ supabaseUrl: null, supabasePublishableKey: null, supabaseConfigured: false });
  });
  it('treats blank values as absent', () => {
    expect(readEnv({ NEXT_PUBLIC_SUPABASE_URL: ' ', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' }).supabaseConfigured).toBe(false);
  });
  it('throws naming the missing half', () => {
    expect(() => readEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.example' })).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
    expect(() => readEnv({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })).toThrow(/NEXT_PUBLIC_SUPABASE_URL is missing/);
  });
  it('rejects a URL without a scheme', () => {
    expect(() =>
      readEnv({ NEXT_PUBLIC_SUPABASE_URL: 'x.supabase.co', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' }),
    ).toThrow(/must start with/);
  });
  it('is configured with both values', () => {
    const e = readEnv({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.example', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' });
    expect(e.supabaseConfigured).toBe(true);
  });
});
