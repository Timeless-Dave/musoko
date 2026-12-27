import { expect, type Page } from '@playwright/test';

/**
 * Signing in through the real sign-in page. The local adapter seeds one account
 * per interface (src/data/seed/users.ts, LOCAL_SIGN_INS).
 */
export const ACCOUNTS = {
  Administrator: { email: 'admin@musoko.local', password: 'musoko-admin' },
  Farmer: { email: 'farmer@musoko.local', password: 'musoko-farmer' },
  Buyer: { email: 'buyer@musoko.local', password: 'musoko-buyer' },
  Business: { email: 'business@musoko.local', password: 'musoko-business' },
} as const;

const pathOf = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}`;
};

/** Signs in with these details and comes back to the page that was open. */
export async function signIn(page: Page, email: string, password: string) {
  const back = page.url().startsWith('http') ? pathOf(page.url()) : '/';
  await page.goto(`/login?next=${encodeURIComponent(back)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Signs in as the seeded account for a role and returns to the page that was open. */
export async function switchRole(page: Page, role: keyof typeof ACCOUNTS) {
  const { email, password } = ACCOUNTS[role];
  await signIn(page, email, password);
}

/** Creates an account and finishes onboarding as the given type. Ends on the last onboarding step. */
export async function signUp(
  page: Page,
  { name, email, password = 'a long passphrase', type }: { name: string; email: string; password?: string; type: 'individual' | 'business' | 'farmer' },
) {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create an account' }).last().click();
  await expect(page).toHaveURL(/\/onboarding/);
  const label = { individual: 'For myself or my household', business: 'For a business or organization', farmer: 'I grow food' }[type];
  await page.locator('label', { has: page.getByRole('radio', { name: new RegExp(label) }) }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
}
