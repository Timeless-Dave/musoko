import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const service = vi.fn();
vi.mock('./clients', () => ({ serviceClient: () => service(), verifiedActor: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

import { defaultSettings } from '@/config/settings';
import { buildSeed } from '@/data/seed';
import type { FarmerProfileId, UserId } from '@/domain/types';
import { plannedWrites } from './farm-store';
import { runBuyerInquiry, runSubmitInquiry } from './inquiry-runner';

describe('the buyer side', () => {
  it.each([[undefined], [{}], [{ honeypot: 1, openedAt: '', sessionKey: '' }], [{ honeypot: 'x'.repeat(501), openedAt: '', sessionKey: '' }]])(
    'refuses signals that are not what the form sends, before touching the database: %j',
    async (signals) => {
      await expect(runSubmitInquiry({} as never, signals)).rejects.toMatchObject({ code: 'spam_suspected' });
      expect(service).not.toHaveBeenCalled();
    },
  );

  it.each([[undefined], [42], ['short'], ['x'.repeat(201)]])('treats a token that cannot be real as unknown: %j', async (token) => {
    await expect(runBuyerInquiry(token)).resolves.toBeNull();
    expect(service).not.toHaveBeenCalled();
  });
});

describe('the inquiry write guard', () => {
  const seed = buildSeed(new Date('2026-12-27T12:00:00Z'), defaultSettings);
  const farmId = 'farm-01' as FarmerProfileId;
  const snapshot = { db: seed, userId: seed.farmer_profiles.find((f) => f.id === farmId)!.userId as UserId, farmId };
  const farmerTables = ['inquiries', 'inquiry_replies', 'inquiry_outcomes', 'inquiry_folders'] as const;
  const other = seed.inquiries.find((i) => i.farmerProfileId !== farmId)!;
  const own = seed.inquiries.find((i) => i.farmerProfileId === farmId)!;

  it('lets a farmer reply to an inquiry sent to their farm', () => {
    const after = {
      ...seed,
      inquiry_replies: [...seed.inquiry_replies, { id: 'r-new' as never, inquiryId: own.id, kind: 'available' as const, message: null, phoneShared: false, createdAt: '2026-12-27T12:00:00Z' }],
    };
    const writes = plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: farmerTables });
    expect(writes.map((w) => w.table)).toEqual(['inquiry_replies']);
  });

  it('refuses a reply on another farm’s inquiry', () => {
    const after = {
      ...seed,
      inquiry_replies: [...seed.inquiry_replies, { id: 'r-x' as never, inquiryId: other.id, kind: 'contact_me' as const, message: null, phoneShared: true, createdAt: '2026-12-27T12:00:00Z' }],
    };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: farmerTables })).toThrow(/beyond your own farm/);
  });

  it('never lets a farmer’s inquiry work change a buyer’s contact', () => {
    const after = {
      ...seed,
      inquiry_buyer_contacts: seed.inquiry_buyer_contacts.map((c) => (c.inquiryId === own.id ? { ...c, phone: null } : c)),
    };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: farmerTables })).toThrow(/tried to change inquiry_buyer_contacts/);
  });

  it('keeps a new inquiry to its two tables', () => {
    const after = { ...seed, farmer_profiles: seed.farmer_profiles.map((f) => (f.id === farmId ? { ...f, farmName: 'X' } : f)) };
    expect(() => plannedWrites(snapshot, after, farmId, { allowAccount: false, tables: ['inquiries', 'inquiry_buyer_contacts'] })).toThrow(
      /tried to change farmer_profiles/,
    );
  });
});

describe('the farmer’s inbox line and the scheduled job', () => {
  const seed = buildSeed(new Date('2026-12-27T12:00:00Z'), defaultSettings);
  const inquiry = seed.inquiries.find((i) => i.productId !== null)!;
  const contact = seed.inquiry_buyer_contacts.find((c) => c.inquiryId === inquiry.id)!;

  it('names what was asked about and nothing about the buyer', async () => {
    const { farmerInquiryLine } = await import('@/domain/inquiry');
    const line = farmerInquiryLine(seed, inquiry, 'inquiry_received', 'inbox-1' as never, new Date())!;
    const owner = seed.farmer_profiles.find((f) => f.id === inquiry.farmerProfileId)!.userId;
    expect(line.userId).toBe(owner);
    expect(line.excerpt).toBe(seed.products.find((p) => p.id === inquiry.productId)!.title);
    const text = JSON.stringify(line);
    for (const value of [contact.name, contact.phone, contact.email, contact.message].filter(Boolean)) expect(text).not.toContain(value as string);
  });

  it('lets the job change inquiries on any farm, but only its own tables', () => {
    const snapshot = { db: seed, userId: '__nobody__' as UserId, farmId: null };
    const tables = ['inquiries', 'inquiry_buyer_contacts', 'search_events', 'aggregate_counts', 'inbox_messages'] as const;
    const closed = { ...seed, inquiries: seed.inquiries.map((i) => ({ ...i, reminderSentAt: '2026-12-27T12:00:00Z' })) };
    expect(plannedWrites(snapshot, closed, null, { allowAccount: false, tables, service: true }).map((w) => w.table)).toEqual(['inquiries']);
    const renamed = { ...seed, farmer_profiles: seed.farmer_profiles.map((f) => ({ ...f, farmName: 'X' })) };
    expect(() => plannedWrites(snapshot, renamed, null, { allowAccount: false, tables, service: true })).toThrow(/tried to change farmer_profiles/);
  });

  it('never lets anyone but the job roll up searches', () => {
    const snapshot = { db: seed, userId: '__nobody__' as UserId, farmId: 'farm-01' as FarmerProfileId };
    const after = { ...seed, search_events: [] };
    expect(() => plannedWrites(snapshot, after, 'farm-01' as FarmerProfileId, { allowAccount: false })).toThrow(/tried to change search_events/);
  });
});
