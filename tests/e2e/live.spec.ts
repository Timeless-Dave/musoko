import { expect, test, type Page } from '@playwright/test';

/**
 * The live site against a Supabase stack. Opt in with E2E_LIVE=1 and a dev
 * server whose .env.local points at it (`pnpm supabase start`, then
 * `pnpm supabase db reset` for the real seed). The rest of the suite runs on
 * the demo: tests/e2e/storage-state.json carries the demo cookie.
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
  await page.getByLabel('Password').fill('a long passphrase');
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
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText('The email or password is not right.')).toBeVisible();

  await page.getByLabel('Password').fill('a long passphrase');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.context().clearCookies();
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Copycat');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a long passphrase');
  await page.getByRole('button', { name: 'Create an account' }).last().click();
  await expect(page.getByText('That email already has an account. Sign in instead.')).toBeVisible();
});

test('/demo switches this browser to the sample data with a way back', async ({ page }) => {
  await page.goto('/demo');
  await expect(page.getByText('You are in the Musoko demo')).toBeVisible();
  await page.goto('/login');
  await expect(page.getByText('Sample sign-ins')).toBeVisible();
  await page.getByLabel('Email').fill('farmer@musoko.local');
  await page.getByLabel('Password').fill('musoko-farmer');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole('link', { name: 'Leave the demo' }).click();
  await expect(page.getByText('You are in the Musoko demo')).toHaveCount(0);
  // The demo farmer does not exist on the live site.
  await page.goto('/login');
  await page.getByLabel('Email').fill('farmer@musoko.local');
  await page.getByLabel('Password').fill('musoko-farmer');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText('The email or password is not right.')).toBeVisible();
});
