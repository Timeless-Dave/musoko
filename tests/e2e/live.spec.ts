import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { choose } from './choose';

/**
 * The live site against a Supabase stack. Opt in with E2E_LIVE=1 and a dev
 * server whose .env.local points at it (`pnpm supabase start`, then
 * `pnpm supabase db reset` for the real seed). The rest of the suite runs on
 * the demo: tests/e2e/storage-state.json carries the demo cookie. Run it with
 * --workers=3 or fewer: the local auth server times out under more parallel sign-ups.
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

  // Not public until Musoko reviews it.
  await page.goto('/farmers/cypress-row-farm');
  await expect(page.getByText('This farm is not listed.')).toBeVisible();
});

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
  await page.goto(`/farmers/${slug}`);
  await expect(page.getByText('This farm is not listed.')).toBeVisible();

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
