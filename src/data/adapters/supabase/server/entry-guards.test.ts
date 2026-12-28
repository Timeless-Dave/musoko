import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const service = vi.fn();
const actor = vi.fn();
vi.mock('./clients', () => ({ serviceClient: () => service(), verifiedActor: () => actor() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

import { runRecordPreviewOpen, runRecordSearch } from './analytics-runner';
import { runBulkRequest, runInstitutionMethod } from './institution-runner';
import { runSupportAdminMethod } from './support-runner';
import { runAdminMethod } from './admin-runner';

beforeEach(() => {
  service.mockReset();
  actor.mockReset();
});

describe('every server entry point checks before it reads', () => {
  it('drops a search that is not what the page sends', async () => {
    for (const input of [null, { rawTerms: 1 }, { rawTerms: 'x'.repeat(501), filters: {}, communityId: null, resultCount: 1 }, { rawTerms: 'kale', filters: [], communityId: null, resultCount: 1 }, { rawTerms: 'kale', filters: {}, communityId: null, resultCount: -1 }]) {
      await runRecordSearch(input);
    }
    expect(service).not.toHaveBeenCalled();
  });

  it('refuses a preview of an unknown kind or surface', async () => {
    await expect(runRecordPreviewOpen({ targetKind: 'user', targetId: 'x', surface: 'map' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(runRecordPreviewOpen({ targetKind: 'farm', targetId: 'x', surface: 'email' })).rejects.toMatchObject({ code: 'not_found' });
    expect(service).not.toHaveBeenCalled();
  });

  it('treats an edit link that cannot be real as no profile', async () => {
    await expect(runInstitutionMethod('getOwnInstitution', ['short'])).resolves.toBeNull();
    await expect(runInstitutionMethod('updateOwnInstitution', [42, {}])).rejects.toMatchObject({ code: 'not_found' });
    await expect(runInstitutionMethod('runRetention' as never, [])).rejects.toMatchObject({ code: 'forbidden' });
    expect(service).not.toHaveBeenCalled();
  });

  it('refuses an order with no lines, or from a form a person did not fill', async () => {
    const signals = { honeypot: '', openedAt: new Date().toISOString(), sessionKey: 'k' };
    await expect(runBulkRequest({ lines: [] } as never, signals)).rejects.toMatchObject({ code: 'invalid' });
    await expect(runBulkRequest({ lines: [] } as never, { honeypot: 1 })).rejects.toMatchObject({ code: 'spam_suspected' });
    expect(service).not.toHaveBeenCalled();
  });

  it.each(['buyer', 'farmer'] as const)('refuses the support desk and the admin desk to a %s', async (role) => {
    service.mockReturnValue({});
    actor.mockResolvedValue({ userId: 'u1', role, farmerProfileId: null, status: 'active' });
    await expect(runSupportAdminMethod('listPeopleForAdmin', [])).rejects.toMatchObject({ code: 'forbidden' });
    await expect(runSupportAdminMethod('setAccountStatus', ['u2', { status: 'suspended', reason: 'x' }])).rejects.toMatchObject({ code: 'forbidden' });
    await expect(runAdminMethod('runRetention', [])).rejects.toMatchObject({ code: 'forbidden' });
    await expect(runAdminMethod('setModeration', [{ kind: 'product', id: 'p', status: 'hidden' }])).rejects.toMatchObject({ code: 'forbidden' });
  });
});
