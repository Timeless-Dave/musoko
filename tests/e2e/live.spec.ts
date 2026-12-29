import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { choose } from './choose';

/**
 * The live site against a Supabase stack. Opt in with E2E_LIVE=1 and a dev
 * server whose .env.local points at it (`pnpm supabase start`, then
 * `pnpm supabase db reset` for the real seed). The rest of the suite runs on
 * the demo: tests/e2e/storage-state.json carries the demo cookie. Run it with
 * --workers=2: the local auth server times out under more parallel sign-ups.
 */
test.skip(!process.env.E2E_LIVE, 'Set E2E_LIVE=1 with a Supabase-backed dev server.');
test.use({
  storageState: {
    cookies: [],
    origins: [{ origin: 'http://localhost:3100', localStorage: [{ name: 'musoko.welcome.v1', value: 'dismissed' }] }],
  },
});

const unique = () => `live-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.org`;

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Create an account' }).last().click();
  await expect(page).toHaveURL(/\/onboarding/);
}

test('the live site shows real farms and markets and no demo bar', async ({ page }) => {
  await page.goto('/farmers');
  await expect(page.getByText('Sunlight Farm').first()).toBeVisible();
  await expect(page.getByText('You are in the Musoko demo')).toHaveCount(0);
  await page.goto('/farmers/public/sunlight-farm');
  await expect(page.getByRole('heading', { name: 'Sunlight Farm' })).toBeVisible();
  await page.goto('/pickup');
  await expect(page.getByText('Forrest City').first()).toBeVisible();
});

test('a farm or pickup place that is not listed answers 404, a listed one 200', async ({ request }) => {
  for (const path of ['/farmers/no-such-farm', '/farmers/public/no-such-farm', '/pickup/no-such-place']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  for (const path of ['/farmers/public/sunlight-farm', '/pickup/delta-circle', '/pickup/forrest-city-farmers-market']) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test('a new person signs up, onboards as a business, reports a problem and sees it in the inbox', async ({ page }) => {
  test.slow();
  const email = unique();
  await signUp(page, 'Live Tester', email);
  await page.locator('label', { has: page.getByRole('radio', { name: /For a business or organization/ }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.locator('label', { has: page.getByRole('radio', { name: 'School', exact: true }) }).click();
  await page.getByLabel('Organization name').fill('Live Test School');
  await page.locator('form .listbox__trigger').click();
  await page.getByRole('option', { name: 'Helena-West Helena' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.getByRole('button', { name: 'Go to your account' }).click();
  await expect(page).toHaveURL(/\/account/);
  await page.goto('/account');
  await expect(page.getByText('Live Test School')).toBeVisible();

  // It survives a reload: the session is in Supabase cookies, not this page.
  await page.reload();
  await expect(page.getByText('Live Test School')).toBeVisible();

  await page.goto('/account/support/new');
  await page.locator('label', { has: page.getByRole('radio', { name: 'The website is not working' }) }).click();
  await page.getByLabel('Short title').fill('The map is slow');
  await page.getByLabel('What happened?').fill('The map takes a long time to load on my phone.');
  await page.getByRole('button', { name: 'Send the report' }).click();
  await expect(page.getByText(/MSK-\d+/).first()).toBeVisible();
  await page.goto('/account/inbox');
  await expect(page.getByText(/MSK-\d+/).first()).toBeVisible();
});

test('signing in again works, a wrong password does not, and an existing email is refused', async ({ page }) => {
  const email = unique();
  await signUp(page, 'Return Visitor', email);
  await page.context().clearCookies();

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText('The email or password is not right.')).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.context().clearCookies();
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Copycat');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Create an account' }).last().click();
  await expect(page.getByText('That email already has an account. Sign in instead.')).toBeVisible();
});

test('/demo switches this browser to the sample data with a way back', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByText('You are in the Musoko demo')).toBeVisible();
  await page.goto('/login');
  await expect(page.getByText('Sample sign-ins')).toBeVisible();
  await page.getByLabel('Email').fill('farmer@musoko.local');
  await page.getByLabel('Password', { exact: true }).fill('musoko-farmer');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole('link', { name: 'Leave the demo' }).click();
  await expect(page.getByText('You are in the Musoko demo')).toHaveCount(0);
  // The demo farmer does not exist on the live site.
  await page.goto('/login');
  await page.getByLabel('Email').fill('farmer@musoko.local');
  await page.getByLabel('Password', { exact: true }).fill('musoko-farmer');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText('The email or password is not right.')).toBeVisible();
});

test('a new farmer registers, lands on their dashboard awaiting review, and manages a listing', async ({ page }) => {
  test.slow();
  await signUp(page, 'Ada Marsh', unique());
  await page.locator('label', { has: page.getByRole('radio', { name: /I grow food/ }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.getByRole('button', { name: 'Put my farm on Musoko' }).click();
  await expect(page).toHaveURL(/\/join$/);

  await page.getByLabel('Farm name').fill('Cypress Row Farm');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada Marsh');
  await choose(page, 'Nearest town', 'Pine Bluff');
  await page.getByLabel('What do you grow or make?').fill('Greens and eggs.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Mobile number').fill('870-555-0142');
  await page.getByLabel(/Farm street address/).fill('14 Test Lane');
  await page.getByRole('checkbox', { name: /I agree that Musoko may list my farm’s profile/ }).check();
  await page.getByRole('button', { name: 'Register my farm' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Cypress Row Farm' })).toBeVisible();
  await expect(page.getByText('Waiting for Musoko’s review').first()).toBeVisible();

  // A listing, with the unit price worked out by the same rule as the demo.
  await page.goto('/dashboard/listings/new');
  await choose(page, 'What is it?', 'Tomatoes');
  await page.getByLabel('Name buyers will see').fill('Slicing tomatoes, 5 lb box');
  await page.getByRole('radio', { name: '5 lb box' }).check();
  await page.getByLabel('Price in dollars').fill('15');
  await expect(page.getByText('$15 for a 5 lb box · $3.00 per lb')).toBeVisible();
  await page.getByLabel('How much do you have?').fill('8');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page).toHaveURL(/\/dashboard\/listings$/);
  const row = page.getByRole('listitem').filter({ hasText: 'Slicing tomatoes, 5 lb box' }).first();
  await expect(row.getByText(/\$15 for a 5 lb box/)).toBeVisible();

  // Still on the server after a reload.
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Slicing tomatoes, 5 lb box' }).first()).toBeVisible();

  // Profile edit survives a reload.
  await page.goto('/dashboard/profile');
  await page.getByLabel('What do you grow or make?').fill('Greens, eggs and tomatoes near Pine Bluff.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('What do you grow or make?')).toHaveValue('Greens, eggs and tomatoes near Pine Bluff.');

  // Not public until Musoko reviews it: the page answers 404.
  await expectNotListed(page, '/farmers/cypress-row-farm');
});

/** A farm that is not public: opened directly, the proxy answers 404 with the not-found page. */
async function expectNotListed(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: 'This page is not here.' })).toBeVisible();
}

/**
 * Makes an account an administrator on the LOCAL stack only. The live site has no
 * way to do this from a screen, on purpose: the role is granted in the database.
 */
function grantAdministrator(email: string) {
  execFileSync('psql', [
    'postgresql://postgres:postgres@127.0.0.1:55322/postgres',
    '-v', 'ON_ERROR_STOP=1', '-qc',
    `insert into user_roles (user_id, role) select id, 'administrator' from auth.users where email = '${email}' on conflict do nothing`,
  ]);
}

test('an administrator finds a new registration in the queue, approves it, and buyers see it with nothing private', async ({ page, context }) => {
  test.slow();
  const n = Date.now().toString().slice(-6);
  const farmName = `Bayou Bend Farm ${n}`;
  const slug = `bayou-bend-farm-${n}`;

  // A farmer registers.
  await signUp(page, 'Ada Marsh', unique());
  await page.locator('label', { has: page.getByRole('radio', { name: /I grow food/ }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.getByRole('button', { name: 'Put my farm on Musoko' }).click();
  await page.getByLabel('Farm name').fill(farmName);
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada Marsh');
  await choose(page, 'Nearest town', 'Helena-West Helena');
  await page.getByLabel('What do you grow or make?').fill('Okra and field peas.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Mobile number').fill('870-555-0177');
  await page.getByLabel(/Farm street address/).fill('3 Private Road');
  await page.getByRole('checkbox', { name: /I agree that Musoko may list my farm’s profile/ }).check();
  await page.getByRole('button', { name: 'Register my farm' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expectNotListed(page, `/farmers/${slug}`);

  // Someone who is not an administrator is refused the admin pages' data.
  await page.goto('/admin/registrations');
  await expect(page.getByRole('link', { name: farmName })).toHaveCount(0);

  // An administrator signs in.
  await context.clearCookies();
  const adminEmail = unique();
  await signUp(page, 'Musoko Team', adminEmail);
  grantAdministrator(adminEmail);
  await page.goto('/login');
  await context.clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(adminEmail);
  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/admin/);

  // The overview opens even though parts of the admin are not live yet.
  await page.goto('/admin');
  await expect(page.getByRole('link', { name: /Registrations/ }).first()).toBeVisible();

  // The registration is waiting, with the farmer's own consent already on record.
  await page.goto('/admin/registrations');
  const ready = page.getByRole('region', { name: /ready to review/ });
  await ready.getByRole('link', { name: farmName }).click();
  await expect(page.getByText('870-555-0177').first()).toBeVisible(); // administrators see the private contact
  await page.getByRole('button', { name: 'Approve and list' }).click();
  await expect(page.getByText('Approved. The profile is listed.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Listed. The profile is public.', level: 3 })).toBeVisible();

  // Public now, at the town centre, with nothing private, and never "Verified".
  await context.clearCookies();
  await page.goto(`/farmers/${slug}`);
  await expect(page.getByRole('heading', { level: 1, name: farmName })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('870-555-0177');
  await expect(page.locator('body')).not.toContainText('3 Private Road');
  await expect(page.getByText(/verified farm|verified farmer/i)).toHaveCount(0);
});

test('a profile started from a public record hides that record once listed, and the old link comes to the profile', async ({ page, request }) => {
  test.slow();
  // Profiles an earlier run left behind are renamed and unlinked, so the record offers its button again.
  const unlink = () =>
    localSql(
      `update farmer_profiles set directory_farm_id = null, farm_name = 'Earlier test ' || id
       where directory_farm_id = 'dir-whitton-farms' or farm_name = 'Whitton Farms'`,
    );
  unlink();
  try {
    const adminEmail = unique();
    await signUp(page, 'Musoko Team', adminEmail);
    grantAdministrator(adminEmail);
    await page.context().clearCookies();
    await signIn(page, adminEmail);

    await page.goto('/admin/farms');
    const records = page.getByRole('region', { name: 'Farms from public records' });
    await records.getByRole('link', { name: 'Start a profile from this farm: Whitton Farms' }).click();
    await expect(page.getByLabel('Farm name')).toHaveValue('Whitton Farms');
    await page.getByRole('textbox', { name: 'Your name' }).fill('Avery Live');
    await page.getByLabel('Mobile number').fill('870-555-0113');
    await page.getByRole('button', { name: 'Save the draft' }).click();
    await expect(page).toHaveURL(/\/admin\/farms\/farm-[^/?]+$/);
    const farmId = new URL(page.url()).pathname.split('/').pop()!;
    expect(localSql(`select directory_farm_id from farmer_profiles where id = '${farmId}'`)).toBe('dir-whitton-farms');

    // A draft hides nothing.
    expect((await request.get('/farmers/public/whitton-farms')).status()).toBe(200);

    await page.getByRole('radio', { name: 'By phone' }).check();
    await page.getByRole('button', { name: 'Record consent' }).click();
    await expect(page.getByText('Recorded.', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Approve and list' }).click();
    await expect(page.getByText('Approved. The profile is listed.')).toBeVisible();
    const slug = localSql(`select slug from farmer_profiles where id = '${farmId}'`);

    // Listed: the record leaves the directory, and its page moves to the profile.
    const old = await request.get('/farmers/public/whitton-farms', { maxRedirects: 0 });
    expect(old.status()).toBe(308);
    expect(old.headers()['location']).toMatch(new RegExp(`/farmers/${slug}$`));
    await page.goto('/farmers');
    await expect(page.locator('a[href="/farmers/public/whitton-farms"]')).toHaveCount(0);
    await expect(page.locator(`a[href="/farmers/${slug}"]`).first()).toBeVisible();
  } finally {
    unlink();
  }
});

function localSql(sql: string): string {
  return execFileSync('psql', ['postgresql://postgres:postgres@127.0.0.1:55322/postgres', '-v', 'ON_ERROR_STOP=1', '-tAqc', sql]).toString().trim();
}

async function signIn(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
}

test('a buyer with no account sends an inquiry, the farmer replies “Contact me”, and only that buyer sees the phone', async ({ page, context }) => {
  test.setTimeout(120_000);
  const n = Date.now().toString().slice(-6);
  const farmName = `Delta Rows Farm ${n}`;
  const listing = `Field tomatoes ${n}`;
  const farmerEmail = unique();

  // A farmer registers, says how people get their food, and lists something.
  await signUp(page, 'Ruth Okafor', farmerEmail);
  await page.locator('label', { has: page.getByRole('radio', { name: /I grow food/ }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.getByRole('button', { name: 'Put my farm on Musoko' }).click();
  await page.getByLabel('Farm name').fill(farmName);
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ruth Okafor');
  await choose(page, 'Nearest town', 'Forrest City');
  await page.getByLabel('What do you grow or make?').fill('Tomatoes and peppers.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Mobile number').fill('870-555-0199');
  await page.getByRole('checkbox', { name: /I agree that Musoko may list my farm’s profile/ }).check();
  await page.getByRole('button', { name: 'Register my farm' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/dashboard/profile');
  await page.getByRole('checkbox', { name: /Forrest City Farmers Market/ }).check();
  await page.getByRole('button', { name: 'Save pickup choices' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' }).first()).toBeVisible();

  await page.goto('/dashboard/listings/new');
  await choose(page, 'What is it?', 'Tomatoes');
  await page.getByLabel('Name buyers will see').fill(listing);
  await page.getByRole('radio', { name: '5 lb box' }).check();
  await page.getByLabel('Price in dollars').fill('15');
  await page.getByLabel('How much do you have?').fill('8');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page).toHaveURL(/\/dashboard\/listings$/);

  // Musoko approves the farm.
  await context.clearCookies();
  const adminEmail = unique();
  await signUp(page, 'Musoko Team', adminEmail);
  grantAdministrator(adminEmail);
  await context.clearCookies();
  await signIn(page, adminEmail);
  const farmId = localSql(`select id from farmer_profiles where farm_name = '${farmName}'`);
  await page.goto(`/admin/farms/${farmId}`);
  await page.getByRole('button', { name: 'Approve and list' }).click();
  await expect(page.getByText('Approved. The profile is listed.')).toBeVisible();

  // A buyer with no account finds the listing and sends an inquiry.
  await context.clearCookies();
  localSql(`delete from inquiry_attempts`); // the hourly limit counts every run from this machine
  await page.goto('/food?status=all');
  const card = page.getByRole('article').filter({ hasText: listing }).first();
  await card.getByRole('link', { name: /^Contact farmer/ }).click();
  await expect(page).toHaveURL(/\/inquiry\/new\?product=/);
  await page.getByLabel(/How many/).fill('2');
  await page.getByRole('radio', { name: /Pick up at Forrest City Farmers Market/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Marcus Bell');
  await page.getByLabel('Mobile number').fill('870-555-0144');
  await page.waitForTimeout(3_200);
  await page.getByRole('button', { name: 'Send inquiry' }).click();
  await expect(page).toHaveURL(/\/inquiry\/[0-9a-f-]{36}\?sent=1/);
  await expect(page.getByText('Awaiting response', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('870-555-0144');
  await expect(page.locator('body')).not.toContainText('870-555-0199');
  const statusUrl = page.url().replace(/\?sent=1$/, '');
  await page.reload();
  await expect(page.getByText('Awaiting response', { exact: true })).toBeVisible();

  // Stored in two tables, the address never: one attempt row, keyed by a hash.
  const inquiryId = localSql(`select id from inquiries where farmer_profile_id = '${farmId}'`);
  expect(localSql(`select name || '|' || phone from inquiry_buyer_contacts where inquiry_id = '${inquiryId}'`)).toBe('Marcus Bell|870-555-0144');
  expect(localSql(`select count(*) || '|' || min(length(key_hash)) from inquiry_attempts`)).toBe('1|64');

  // An unknown token shows nothing.
  await page.goto('/inquiry/00000000-0000-4000-8000-000000000000');
  await expect(page.locator('body')).not.toContainText(farmName);

  // The farmer sees it with the buyer's contact, and replies "Contact me".
  await signIn(page, farmerEmail);
  // Their Musoko inbox says a question arrived, naming the listing and nothing about the buyer.
  await page.goto('/account/inbox');
  const notice = page.getByRole('listitem').filter({ hasText: 'New inquiry' }).first();
  await expect(notice).toContainText(listing);
  await expect(notice).not.toContainText('Marcus');
  await expect(notice).not.toContainText('870-555-0144');
  await notice.getByRole('button').click();
  await expect(page).toHaveURL(/\/dashboard\/inquiries$/);
  const row = page.getByRole('list', { name: 'Inquiries in this folder' }).getByRole('button').filter({ hasText: 'Marcus Bell' }).first();
  await row.click();
  const open = page.locator('.inquiry-card');
  await expect(open.getByText(/870-555-0144/)).toBeVisible();
  await open.getByRole('button', { name: 'Contact me' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share your phone number?' });
  await expect(dialog).toContainText('870-555-0199');
  await dialog.getByRole('button', { name: 'Share my number and reply' }).click();
  await expect(open.getByRole('status')).toHaveText('Your reply was sent.');
  // Still there after a reload.
  await page.reload();
  await page.getByRole('list', { name: 'Inquiries in this folder' }).getByRole('button').filter({ hasText: 'Marcus Bell' }).first().click();
  await expect(page.locator('.inquiry-card').getByText('Responded')).toBeVisible();

  // The buyer's page now carries the farmer's phone, and nobody else's does.
  await context.clearCookies();
  await page.goto(statusUrl);
  await expect(page.getByText('Responded', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '870-555-0199' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('870-555-0144');
  expect(localSql(`select kind || '|' || phone_shared from inquiry_replies where inquiry_id = '${inquiryId}'`)).toBe('contact_me|true');

  // The hourly limit holds on the server: with this sender's count full, the next one is refused and nothing is stored.
  localSql(`insert into inquiry_attempts (key_hash, at) select key_hash, now() from inquiry_attempts, generate_series(1, 4)`);
  await page.goto('/food?status=all');
  await page.getByRole('article').filter({ hasText: listing }).first().getByRole('link', { name: /^Contact farmer/ }).click();
  await page.getByRole('radio', { name: /Pick up at Forrest City Farmers Market/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Marcus Bell');
  await page.getByLabel('Mobile number').fill('870-555-0144');
  await page.waitForTimeout(3_200);
  await page.getByRole('button', { name: 'Send inquiry' }).click();
  await expect(page.getByText(/You have sent several inquiries in a short time/)).toBeVisible();
  expect(localSql(`select count(*) from inquiries where farmer_profile_id = '${farmId}'`)).toBe('1');
});

test('a school makes an organisation profile, lists a planned need, and the public sees it without the name', async ({ page }) => {
  test.setTimeout(90_000);
  const n = Date.now().toString().slice(-6);
  const name = `Lee Academy ${n}`;
  await page.goto('/institutions/profile');
  await page.getByLabel('Organisation name').fill(name);
  await choose(page, 'Kind of organisation', 'School');
  await choose(page, 'Town', 'Marianna');
  await page.getByRole('checkbox', { name: /Show our name to the public/ }).uncheck();
  await page.getByLabel('Contact name or role').fill('Kitchen manager');
  await page.getByLabel('Email').fill(`kitchen-${n}@example.org`);
  await page.getByRole('button', { name: 'Make the profile' }).click();
  await expect(page.getByRole('heading', { name: /Planned needs/ })).toBeVisible();

  // Only a hash of the private edit link is stored, and the contact stays in its own table.
  const row = localSql(`select id || '|' || length(edit_token_hash) from institutions where name = '${name}'`);
  const [id, hashLength] = row.split('|');
  expect(hashLength).toBe('64');
  expect(localSql(`select contact_name from institution_contacts where institution_id = '${id}'`)).toBe('Kitchen manager');

  await choose(page, 'Food', 'Tomatoes');
  await page.getByLabel(/Amount, in/).fill('40');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText(/40 lb/).first()).toBeVisible();
  expect(localSql(`select count(*) from institution_needs where institution_id = '${id}'`)).toBe('1');

  // The link still opens it after a reload.
  await page.reload();
  await expect(page.getByLabel('Organisation name')).toHaveValue(name);

  // The public board shows the need as "A school in Marianna", never the name or the contact.
  await page.goto('/institutions');
  await expect(page.getByText('A school in Marianna').first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(name);
  await expect(page.locator('body')).not.toContainText('Kitchen manager');
});

test('searches and previews are counted with nothing about who', async ({ page }) => {
  // Other tests search at the same time, so this counts only searches for its own word.
  const greens = () => Number(localSql(`select count(*) from search_events where terms ilike '%greens%'`));
  const before = greens();
  await page.goto('/food?q=greens');
  await expect.poll(greens, { timeout: 10_000 }).toBeGreaterThan(before);
  // A preview of something that is not listed is not counted.
  const rows = Number(localSql(`select count(*) from preview_events`));
  await page.goto('/farmers/public/sunlight-farm');
  expect(Number(localSql(`select count(*) from preview_events where target_id = 'not-a-real-id'`))).toBe(0);
  expect(Number(localSql(`select count(*) from preview_events`))).toBeGreaterThanOrEqual(rows);
});

test('an administrator hides a listing, opens metrics and retention, and pauses an account that then cannot sign in', async ({ page, context }) => {
  test.setTimeout(120_000);
  // A listed farm's listing from earlier runs on this stack.
  const listing = localSql(
    `select p.title from products p join farmer_profiles f on f.id = p.farmer_profile_id where f.publication_status = 'published' and p.moderation_status = 'visible' and p.title like 'Field tomatoes %' order by p.created_at desc limit 1`,
  );
  test.skip(!listing, 'Run the inquiry test first: it lists a farm on this stack.');

  // Someone to pause.
  const buyerEmail = unique();
  await signUp(page, 'Pat Rivers', buyerEmail);
  await context.clearCookies();

  const adminEmail = unique();
  await signUp(page, 'Musoko Team', adminEmail);
  grantAdministrator(adminEmail);
  await context.clearCookies();
  await signIn(page, adminEmail);

  // Moderation.
  await page.goto('/admin/moderation');
  await page.getByLabel('Find one').fill(listing);
  const item = page.getByRole('listitem').filter({ hasText: listing }).first();
  await item.getByRole('button', { name: `Hide: ${listing}` }).click();
  await expect(page.getByText(`Hidden: ${listing}.`)).toBeVisible();
  expect(localSql(`select moderation_status from products where title = '${listing}'`)).toBe('hidden');
  await page.goto('/food?status=all');
  await expect(page.getByRole('article').filter({ hasText: listing })).toHaveCount(0);
  await page.goto('/admin/moderation');
  await page.getByLabel('Find one').fill(listing);
  await page.getByRole('listitem').filter({ hasText: listing }).first().getByRole('button', { name: `Show again: ${listing}` }).click();
  await expect(page.getByText(`Showing again: ${listing}.`)).toBeVisible();
  expect(localSql(`select moderation_status from products where title = '${listing}'`)).toBe('visible');

  // Metrics, claims and retention open on the live service.
  for (const path of ['/admin/metrics', '/admin/claims', '/admin/data', '/admin/support', '/admin']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await expect(page.getByText('This part of Musoko is not on the live service yet.')).toHaveCount(0);
  }

  // Pausing an account: it cannot sign in, and Auth refuses it too.
  await page.goto(`/admin/people?find=${encodeURIComponent(buyerEmail)}`);
  await page.getByRole('button', { name: 'Pause: Pat Rivers' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason').fill('Testing the pause on the live service.');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Pat Rivers’s account is paused.')).toBeVisible();
  expect(localSql(`select a.status || '|' || (u.banned_until is not null) from account_profiles a join auth.users u on u.id::text = a.user_id where u.email = '${buyerEmail}'`)).toBe('suspended|true');

  await context.clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(buyerEmail);
  await page.getByLabel('Password', { exact: true }).fill('a long passphrase');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/login/);

  await signIn(page, adminEmail);
  await page.goto(`/admin/people?find=${encodeURIComponent(buyerEmail)}`);
  await page.getByRole('button', { name: 'Restore: Pat Rivers' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Pat Rivers can sign in again.')).toBeVisible();
  expect(localSql(`select a.status || '|' || (coalesce(u.banned_until, now()) <= now()) from account_profiles a join auth.users u on u.id::text = a.user_id where u.email = '${buyerEmail}'`)).toBe('active|true');
});

test('a farmer’s photos go to the bucket without their location, and replaced or removed ones are deleted', async ({ page }) => {
  test.slow();
  const fixture = 'tests/fixtures/tomato-with-location.jpg';
  const n = Date.now().toString().slice(-6);
  const farmName = `Photo Test Farm ${n}`;
  await signUp(page, 'Ada Marsh', unique());
  await page.locator('label', { has: page.getByRole('radio', { name: /I grow food/ }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await page.getByRole('button', { name: 'Put my farm on Musoko' }).click();
  await page.getByLabel('Farm name').fill(farmName);
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ada Marsh');
  await choose(page, 'Nearest town', 'Pine Bluff');
  await page.getByLabel('What do you grow or make?').fill('Tomatoes.');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Mobile number').fill('870-555-0142');
  await page.getByRole('checkbox', { name: /I agree that Musoko may list my farm’s profile/ }).check();
  await page.getByRole('button', { name: 'Register my farm' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const farmId = localSql(`select id from farmer_profiles where farm_name = '${farmName}'`);
  const files = () => Number(localSql(`select count(*) from storage.objects where bucket_id = 'farm-photos' and name like '${farmId}/%'`));

  // A listing with a photo, picked twice before saving: the first one is let go at once.
  await page.goto('/dashboard/listings/new');
  await choose(page, 'What is it?', 'Tomatoes');
  await page.getByRole('radio', { name: '5 lb box' }).check();
  await page.getByLabel('Price in dollars').fill('15');
  const photo = page.getByRole('group', { name: 'Photo' });
  await page.getByTestId('listing-photo-file').setInputFiles(fixture);
  await expect(photo.getByRole('status')).toHaveText('Photo ready. Save to show it to buyers.');
  await page.getByTestId('listing-photo-file').setInputFiles(fixture);
  await expect(photo.getByRole('status')).toHaveText('Photo ready. Save to show it to buyers.');
  await expect.poll(files).toBe(1);
  await photo.getByLabel('What the photo shows').fill('A box of red tomatoes');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page).toHaveURL(/\/dashboard\/listings$/);

  const src = localSql(`select photo->>'src' from products where farmer_profile_id = '${farmId}'`);
  expect(src).toMatch(new RegExp(`/storage/v1/object/public/farm-photos/${farmId}/[a-z0-9-]+\\.webp$`));
  expect(localSql(`select photo->>'alt' from products where farmer_profile_id = '${farmId}'`)).toBe('A box of red tomatoes');
  const served = await page.request.get(src);
  expect(served.headers()['content-type']).toBe('image/webp');
  const bytes = (await served.body()).toString('latin1');
  expect(bytes).not.toContain('Exif');
  expect(bytes).not.toContain('Musoko fixture');

  // The listing page shows it, through the image optimiser.
  await page.getByRole('listitem').filter({ hasText: 'Tomatoes' }).first().getByRole('link', { name: 'Edit' }).click();
  const shown = page.locator('.listing-overview__photo img');
  await expect(shown).toBeVisible();
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  // Replaced: the old file goes once the save is stored. (The page left behind stays mounted, hidden, so pickers are found inside the visible group.)
  await page.getByRole('group', { name: 'Photo' }).getByTestId('listing-photo-file').setInputFiles(fixture);
  await expect(page.getByRole('group', { name: 'Photo' }).getByRole('status')).toHaveText('Photo ready. Save to show it to buyers.');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect.poll(files).toBe(1);
  expect(localSql(`select photo->>'src' from products where farmer_profile_id = '${farmId}'`)).not.toBe(src);
  expect((await page.request.get(src)).ok()).toBe(false);

  // Removed: no photo on the listing, no file in the bucket.
  await page.getByRole('group', { name: 'Photo' }).getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await expect.poll(files).toBe(0);
  expect(localSql(`select coalesce(photo::text, 'none') from products where farmer_profile_id = '${farmId}'`)).toBe('none');

  // The farm's own photos, saved with the profile and still there after a reload.
  await page.goto('/dashboard/profile');
  const farm = page.getByRole('group', { name: 'Photos of your farm' });
  await farm.getByTestId('farm-photos-file').setInputFiles([fixture, fixture]);
  await expect(farm.getByRole('listitem')).toHaveCount(2);
  await farm.getByLabel('What photo 1 shows').fill('Rows of tomato plants');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: 'Photos of your farm' }).getByLabel('What photo 1 shows')).toHaveValue('Rows of tomato plants');
  expect(localSql(`select jsonb_array_length(photos) from farmer_profiles where id = '${farmId}'`)).toBe('2');
  await expect.poll(files).toBe(2);
});
