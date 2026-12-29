import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choose } from './choose';
import { ACCOUNTS, signIn, signUp, switchRole } from './session';

/**
 * Accounts: sign-in and sign-up, onboarding, reports and the inbox, and the
 * administrator's reports and people pages. No demo chrome anywhere.
 */
const check = async (page: import('@playwright/test').Page) =>
  expect((await new AxeBuilder({ page }).disableRules(['color-contrast']).analyze()).violations).toEqual([]);

test('no page carries the demo strip, the role switcher or the watermark', async ({ page }) => {
  for (const path of ['/', '/food', '/farmers', '/farmers-markets', '/about', '/map']) {
    await page.goto(path);
    await expect(page.getByRole('complementary', { name: 'Demo mode' })).toHaveCount(0);
    await expect(page.getByText('Viewing as')).toHaveCount(0);
    await expect(page.locator('.watermark')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  }
});

test('the theme survives a reload and is set before first paint', async ({ page }) => {
  await page.goto('/');
  const start = await page.locator('html').getAttribute('data-theme');
  const next = start === 'yellow' ? 'green' : 'yellow';
  await page.getByRole('switch', { name: `Switch to the ${next} theme` }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next);
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      (window as unknown as { __themeAtParse: string | null }).__themeAtParse = document.documentElement.getAttribute('data-theme');
    });
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next);
  expect(await page.evaluate(() => (window as unknown as { __themeAtParse: string }).__themeAtParse)).toBe(next);
});

test('each seeded account lands in its own interface', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ACCOUNTS.Administrator.email);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNTS.Administrator.password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto('/login');
  await page.getByLabel('Email').fill(ACCOUNTS.Business.email);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNTS.Business.password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText('Levee Street Kitchen')).toBeVisible();
});

test('a wrong password says so without saying whether the email exists', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('nobody@example.org');
  await page.getByLabel('Password', { exact: true }).fill('whatever123');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText('The email or password is not right.')).toBeVisible();
});

test('a page of the account sends a signed-out visitor to sign in, and back after', async ({ page }) => {
  await page.goto('/account/support');
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Fsupport/);
  await page.getByLabel('Email').fill(ACCOUNTS.Buyer.email);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNTS.Buyer.password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/account\/support$/);
});

test('a business signs up, reports a problem, the team answers, and the answer reaches the inbox', async ({ page }) => {
  test.slow();
  await signUp(page, { name: 'Dana Pruitt', email: 'dana@example.org', type: 'business' });
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByText('Choose what kind of organization this is.')).toBeVisible();
  await page.locator('label', { has: page.getByRole('radio', { name: 'Hospital' }) }).click();
  await page.getByLabel('Organization name').fill('Delta Regional Hospital');
  await choose(page.getByRole('main'), 'Your town', 'Helena-West Helena');
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByRole('heading', { name: 'How Musoko works' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Send one order to several farms' })).toBeVisible();
  await page.getByRole('button', { name: 'Go to your account' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText('Delta Regional Hospital')).toBeVisible();

  // Report a problem.
  await page.goto('/account/support/new');
  await page.getByRole('button', { name: 'Send the report' }).click();
  await expect(page.getByText('Choose what this is about.')).toBeVisible();
  await page.locator('label', { has: page.getByRole('radio', { name: /A listing/ }) }).click();
  await page.getByLabel('Short title').fill('Okra price looks wrong');
  await page.getByLabel('What happened?').fill('The okra listing says one dollar for a bushel, which seems off.');
  await page.getByRole('button', { name: 'Send the report' }).click();
  // Sending saves the report and opens its page, which the dev server may still be compiling
  // when the whole suite runs at once.
  await expect(page.getByText(/Sent\. Your reference is MSK-\d+/)).toBeVisible({ timeout: 20_000 });
  const reference = (await page.getByText(/Sent\. Your reference is/).textContent())!.match(/MSK-\d+/)![0];
  await expect(page.getByText('The Musoko team has it and will look soon.')).toBeVisible();

  // The team answers.
  await switchRole(page, 'Administrator');
  await page.goto('/admin/support');
  await page.getByRole('link', { name: /Okra price looks wrong/ }).click();
  await expect(page.getByText('dana@example.org')).toBeVisible();
  await page.getByLabel('Reply to the reporter').fill('Thanks. We are checking with the farmer today.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent. The reporter has it in their inbox.')).toBeVisible();

  // The reporter sees it in the inbox, and opening it marks it read.
  await signIn(page, 'dana@example.org', 'a long passphrase');
  await page.goto('/account/inbox');
  const line = page.getByRole('button', { name: new RegExp(`Musoko replied on ${reference}`) });
  await expect(line).toContainText('Unread');
  await line.click();
  await expect(page.getByText('Thanks. We are checking with the farmer today.')).toBeVisible();
  await expect(page.getByText('Someone on the Musoko team is working on it.')).toBeVisible();
  await page.goto('/account/inbox');
  await expect(page.getByRole('button', { name: new RegExp(`Musoko replied on ${reference}`) })).not.toContainText('Unread');
});

test('an administrator pauses a person, who then cannot sign in, and restores them', async ({ page }) => {
  await page.goto('/');
  await switchRole(page, 'Administrator');
  await page.goto('/admin/people?find=buyer%40musoko.local');
  await page.getByRole('button', { name: 'Pause: Renata Voss' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await expect(dialog.getByText('Say why. The person will read this.')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Repeated messages to farmers after being asked to stop.');
  await dialog.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Renata Voss’s account is paused.')).toBeVisible();

  await page.goto('/login');
  await page.getByLabel('Email').fill(ACCOUNTS.Buyer.email);
  await page.getByLabel('Password', { exact: true }).fill(ACCOUNTS.Buyer.password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByText(/This account is paused by Musoko/)).toBeVisible();

  await switchRole(page, 'Administrator');
  await page.goto('/admin/people?find=buyer%40musoko.local');
  await page.getByRole('button', { name: 'Restore: Renata Voss' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText('Renata Voss can sign in again.')).toBeVisible();
});

test('A11Y-1: sign-in, onboarding and account pages have no accessibility violations', async ({ page }) => {
  test.slow();
  for (const path of ['/login', '/signup']) {
    await page.goto(path);
    await check(page);
  }
  await page.goto('/');
  await switchRole(page, 'Business');
  for (const path of ['/account', '/account/inbox', '/account/support', '/account/support/new', '/account/settings', '/onboarding']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await check(page);
  }
  await switchRole(page, 'Administrator');
  for (const path of ['/admin/support', '/admin/people']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await check(page);
  }
});

test('the password field has an eye button that shows and hides what was typed', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('a long passphrase');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(password).toHaveValue('a long passphrase');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  // Shown, then sent with Enter: it is hidden again first.
  await page.getByRole('button', { name: 'Show password' }).click();
  await page.getByLabel('Email').fill('nobody@example.org');
  await password.press('Enter');
  await expect(password).toHaveAttribute('type', 'password');
});
