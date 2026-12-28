// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { statusLink } from './messages';

afterEach(() => vi.unstubAllEnvs());

describe('status links in texts and emails sent by the server', () => {
  it('use the site address when it is set, without a doubled slash', () => {
    vi.stubEnv('MUSOKO_SITE_URL', 'https://musoko.example/');
    expect(statusLink('tok')).toBe('https://musoko.example/inquiry/tok');
  });

  it('use the production address in production, and the deployment’s own on a preview', () => {
    vi.stubEnv('MUSOKO_SITE_URL', '');
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'getmusoko.vercel.app');
    vi.stubEnv('VERCEL_URL', 'getmusoko-abc123.vercel.app');
    expect(statusLink('tok')).toBe('https://getmusoko.vercel.app/inquiry/tok');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(statusLink('tok')).toBe('https://getmusoko-abc123.vercel.app/inquiry/tok');
  });
});
