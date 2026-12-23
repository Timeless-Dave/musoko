import { describe, expect, it } from 'vitest';
import { asId, type TicketId, type UserId } from '@/domain/types';
import type { Actor, Session } from '../../ports/auth';
import { GatewayError } from '../../ports/errors';
import { DEMO_ACCOUNTS, LOCAL_SIGN_INS } from '../../seed';
import { createDemoServices } from './index';
import { createMemoryStorage, DEMO_STORAGE_KEY, type DemoState, type DemoStorage } from './store';

const NOW = new Date('2026-12-13T15:00:00.000Z');

function setup(storage: DemoStorage = createMemoryStorage()) {
  const services = createDemoServices({ clock: { now: () => NOW }, storage });
  const raw = () => storage.getItem(DEMO_STORAGE_KEY)!;
  const state = () => (JSON.parse(raw()) as { state: DemoState }).state;
  return { services, gateway: services.gateway, auth: services.auth, state, raw };
}

const admin: Actor = { role: 'administrator', userId: DEMO_ACCOUNTS.administrator.userId, farmerProfileId: null };
const buyer: Actor = { role: 'buyer', userId: DEMO_ACCOUNTS.buyer.userId, farmerProfileId: null };
const farmer: Actor = { role: 'farmer', userId: DEMO_ACCOUNTS.farmer.userId, farmerProfileId: DEMO_ACCOUNTS.farmer.farmerProfileId };
const actorOf = (s: Session): Actor => ({ role: s.role, farmerProfileId: s.farmerProfileId, userId: s.user.id });

const failure = async (promise: Promise<unknown>): Promise<GatewayError> => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof GatewayError) return error;
    throw error;
  }
  throw new Error('expected the call to reject');
};

const report = {
  category: 'listing' as const,
  title: 'The okra price looks wrong',
  body: 'The listing says one dollar for a whole bushel. Is that right?',
  about: { kind: 'product' as const, id: 'prod-001', label: 'Okra' },
};

describe('signing up and in', () => {
  it('signs in each seeded account to its own role', async () => {
    const { auth } = setup();
    const roles: string[] = [];
    for (const account of LOCAL_SIGN_INS) {
      const session = await auth.signIn({ email: account.email, password: account.password });
      roles.push(`${session.role}:${session.accountType}`);
      await auth.signOut();
    }
    expect(roles).toEqual(['administrator:administrator', 'farmer:farmer', 'buyer:individual', 'buyer:business']);
  });

  it('gives one answer for an unknown email and a wrong password', async () => {
    const { auth } = setup();
    const unknown = await failure(auth.signIn({ email: 'nobody@example.org', password: 'whatever1' }));
    const wrong = await failure(auth.signIn({ email: 'buyer@musoko.local', password: 'not-the-password' }));
    expect(unknown.detail.fields).toEqual({ password: 'credentials_wrong' });
    expect(wrong.detail.fields).toEqual({ password: 'credentials_wrong' });
    expect(await auth.getSession()).toBeNull();
  });

  it('makes an account that needs onboarding, keeps no password, and refuses the same email twice', async () => {
    const { auth, raw } = setup();
    const session = await auth.signUp({ displayName: 'Ada Marsh', email: ' Ada@Example.org ', password: 'a long passphrase' });
    expect(session).toMatchObject({ role: 'buyer', accountType: null, onboarded: false, user: { email: 'ada@example.org' } });
    expect(raw()).not.toContain('a long passphrase');
    await auth.signOut();
    expect((await failure(auth.signUp({ displayName: 'Ada', email: 'ada@example.org', password: 'another one' }))).detail.fields).toEqual({ email: 'email_taken' });
    expect((await auth.signIn({ email: 'ADA@example.org', password: 'a long passphrase' })).user.id).toBe(session.user.id);
  });

  it('keeps the sign-in through a reload', async () => {
    const storage = createMemoryStorage();
    await setup(storage).auth.signIn({ email: 'business@musoko.local', password: 'musoko-business' });
    expect((await setup(storage).auth.getSession())?.accountType).toBe('business');
  });
});

describe('onboarding', () => {
  it('records a business with its kind and name, and an individual without', async () => {
    const { auth, gateway } = setup();
    const actor = actorOf(await auth.signUp({ displayName: 'Dee', email: 'dee@example.org', password: 'long enough' }));
    expect((await failure(gateway.completeOnboarding(actor, { accountType: 'business', businessKind: null, organizationName: null, communityId: null }))).detail.fields).toEqual({
      businessKind: 'kind_required',
      organizationName: 'organization_required',
    });
    const done = await gateway.completeOnboarding(actor, { accountType: 'business', businessKind: 'hospital', organizationName: 'Delta Health', communityId: 'com-helena-west-helena' });
    expect(done.profile).toMatchObject({ accountType: 'business', businessKind: 'hospital', organizationName: 'Delta Health' });
    expect(await auth.getSession()).toMatchObject({ role: 'buyer', accountType: 'business', onboarded: true });
  });

  it('makes a farmer a farmer, so the dashboard and the join form open', async () => {
    const { auth, gateway } = setup();
    const actor = actorOf(await auth.signUp({ displayName: 'Lee', email: 'lee@example.org', password: 'long enough' }));
    await gateway.completeOnboarding(actor, { accountType: 'farmer', businessKind: null, organizationName: null, communityId: null });
    expect(await auth.getSession()).toMatchObject({ role: 'farmer', farmerProfileId: null, onboarded: true });
  });

  it('does not let a farmer with a farm become a buyer', async () => {
    const { gateway } = setup();
    const error = await failure(gateway.completeOnboarding(farmer, { accountType: 'individual', businessKind: null, organizationName: null, communityId: null }));
    expect(error.detail.fields).toEqual({ accountType: 'farm_exists' });
  });
});

describe('reports and the inbox', () => {
  it('opens a ticket with a reference, and tells the reporter it arrived', async () => {
    const { gateway } = setup();
    const ticket = await gateway.createTicket(buyer, report);
    expect(ticket).toMatchObject({ reference: 'MSK-1001', status: 'open', about: { kind: 'product', id: 'prod-001' } });
    const inbox = await gateway.listInbox(buyer);
    expect(inbox[0]).toMatchObject({ kind: 'ticket_received', ticketId: ticket.id, readAt: null });
  });

  it('shows a person only their own tickets, and answers someone else’s as missing', async () => {
    const { gateway } = setup();
    const ticket = await gateway.createTicket(buyer, report);
    expect(await gateway.listOwnTickets(farmer)).toEqual([]);
    expect((await failure(gateway.getOwnTicket(farmer, ticket.id))).code).toBe('not_found');
    expect((await failure(gateway.replyToOwnTicket(farmer, ticket.id, { body: 'Mine now' }))).code).toBe('not_found');
  });

  it('carries the team’s reply and status to the reporter’s inbox, signed “Musoko”', async () => {
    const { gateway } = setup();
    const ticket = await gateway.createTicket(buyer, report);
    await gateway.respondToTicket(admin, ticket.id, { body: 'We are checking with the farmer.', status: 'in_progress', priority: 'normal' });
    await gateway.respondToTicket(admin, ticket.id, { body: '', status: 'resolved', priority: 'normal' });

    const thread = await gateway.getOwnTicket(buyer, ticket.id);
    expect(thread.ticket.status).toBe('resolved');
    expect(thread.messages.filter((m) => m.from === 'musoko').every((m) => m.authorName === 'Musoko')).toBe(true);
    const kinds = (await gateway.listInbox(buyer)).map((m) => m.kind);
    expect(kinds).toEqual(expect.arrayContaining(['ticket_received', 'ticket_reply', 'ticket_status']));

    await gateway.markInboxRead(buyer, 'all');
    expect((await gateway.listInbox(buyer)).every((m) => m.readAt !== null)).toBe(true);
  });

  it('reopens a resolved ticket when the reporter writes, and refuses a closed one', async () => {
    const { gateway } = setup();
    const ticket = await gateway.createTicket(buyer, report);
    await gateway.respondToTicket(admin, ticket.id, { body: 'Fixed.', status: 'resolved', priority: 'normal' });
    expect((await gateway.replyToOwnTicket(buyer, ticket.id, { body: 'Still wrong.' })).ticket.status).toBe('open');
    await gateway.respondToTicket(admin, ticket.id, { body: '', status: 'closed', priority: 'normal' });
    expect((await failure(gateway.replyToOwnTicket(buyer, ticket.id, { body: 'Hello?' }))).detail.fields).toEqual({ body: 'ticket_closed' });
  });

  it('refuses an empty response', async () => {
    const { gateway } = setup();
    const ticket = await gateway.createTicket(buyer, report);
    expect((await failure(gateway.respondToTicket(admin, ticket.id, { body: ' ', status: 'open', priority: 'normal' }))).detail.fields).toEqual({ body: 'nothing_to_send' });
  });
});

describe('administrators only', () => {
  it('refuses the queue and the people list to a buyer, a farmer, and a farmer who claims to be an administrator', async () => {
    const { gateway } = setup();
    for (const actor of [buyer, farmer, { ...farmer, role: 'administrator' as const }]) {
      expect((await failure(gateway.listTicketsForAdmin(actor))).code).toBe('forbidden');
      expect((await failure(gateway.listPeopleForAdmin(actor))).code).toBe('forbidden');
      expect((await failure(gateway.setAccountStatus(actor, DEMO_ACCOUNTS.buyer.userId, { status: 'suspended', reason: 'x' }))).code).toBe('forbidden');
    }
    expect((await failure(gateway.getTicketForAdmin(buyer, asId<TicketId>('ticket-x')))).code).toBe('forbidden');
  });

  it('suspends a farmer: they cannot sign in, their farm leaves the site, and a restore lets them back in', async () => {
    const { gateway, auth } = setup();
    const slug = (await gateway.listPublicFarms()).find((f) => f.id === DEMO_ACCOUNTS.farmer.farmerProfileId)!.slug;

    expect((await failure(gateway.setAccountStatus(admin, DEMO_ACCOUNTS.farmer.userId, { status: 'suspended', reason: '' }))).detail.fields).toEqual({ reason: 'reason_required' });
    const row = await gateway.setAccountStatus(admin, DEMO_ACCOUNTS.farmer.userId, { status: 'suspended', reason: 'Listings did not match the farm.' });
    expect(row).toMatchObject({ status: 'suspended', farmName: expect.any(String) });
    expect(await gateway.getPublicFarmBySlug(slug)).toBeNull();
    expect((await failure(auth.signIn({ email: 'farmer@musoko.local', password: 'musoko-farmer' }))).detail.fields).toEqual({ email: 'account_suspended' });
    expect((await failure(gateway.listOwnTickets(farmer))).code).toBe('forbidden');

    await gateway.setAccountStatus(admin, DEMO_ACCOUNTS.farmer.userId, { status: 'active', reason: '' });
    expect((await auth.signIn({ email: 'farmer@musoko.local', password: 'musoko-farmer' })).role).toBe('farmer');
  });

  it('cannot suspend themself, and reports an unknown person as missing', async () => {
    const { gateway } = setup();
    expect((await failure(gateway.setAccountStatus(admin, admin.userId, { status: 'suspended', reason: 'x' }))).detail.fields).toEqual({ status: 'own_account' });
    expect((await failure(gateway.setAccountStatus(admin, asId<UserId>('nobody'), { status: 'suspended', reason: 'x' }))).code).toBe('not_found');
  });

  it('lists people with their type and organization', async () => {
    const { gateway } = setup();
    const people = await gateway.listPeopleForAdmin(admin);
    expect(people.find((p) => p.accountType === 'business')).toMatchObject({ organizationName: 'Levee Street Kitchen', businessKind: 'restaurant' });
  });
});
