import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { choose } from './choose';

/**
 * Step 4: map, equivalent list, markets list. IDs refer to docs/ACCEPTANCE.md.
 */

/** Bring the map to the middle of the screen before clicking a pin. */
const centreMap = (page: Page) => page.locator('.map-canvas').evaluate((el) => el.scrollIntoView({ block: 'center' }));

const previewEvents = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('musoko.demo.v1');
    if (!raw) return [];
    return JSON.parse(raw).state.db.preview_events as Array<{
      targetId: string;
      surface: string;
      count: number;
      day: string;
    }>;
  });

const total = (events: Awaited<ReturnType<typeof previewEvents>>, targetId: string, surface: string) =>
  events.filter((e) => e.targetId === targetId && e.surface === surface).reduce((n, e) => n + e.count, 0);

test('A11Y-2: the map is the default on /map and the list is one tap away', async ({ page }) => {
  await page.goto('/map');
  await expect(page.getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.maplibregl-map')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: 'List' }).click();
  await expect(page.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Farmers markets', level: 2 })).toBeVisible();
});

test('the list is the whole map in words, with no demo marks', async ({ page }) => {
  await page.goto('/map?view=list');
  const rows = page.locator('.place-row');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  expect(count).toBeGreaterThan(10);
  await expect(page.getByRole('status').filter({ hasText: `${count} places` })).toBeVisible();
  await expect(page.locator('.demo-mark')).toHaveCount(0);
  for (const group of ['Farmers markets', 'Pickup points', 'Farms']) {
    await expect(page.getByRole('heading', { name: group, level: 2 })).toBeVisible();
  }
});

test('filters narrow both views and live in the URL', async ({ page }) => {
  await page.goto('/map?view=list');
  await expect(page.locator('.place-row').first()).toBeVisible();
  const all = await page.locator('.place-row').count();
  await choose(page, 'Show', 'Farmers markets');
  await expect(page).toHaveURL(/show=market/);
  await expect(page.getByRole('heading', { name: 'Farms', level: 2 })).toHaveCount(0);
  const markets = await page.locator('.place-row').count();
  expect(markets).toBeGreaterThan(0);
  expect(markets).toBeLessThan(all);

  await choose(page, 'Town', 'Helena-West Helena');
  await expect(page).toHaveURL(/town=helena-west-helena/);
  for (const text of await page.locator('.place-row').allInnerTexts()) expect(text).toContain('Helena-West Helena');

  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.locator('.place-row')).toHaveCount(all);
});

test('DATA-4: opening a market or pickup preview in the list adds one anonymous count, closing adds none', async ({
  page,
}) => {
  await page.goto('/map?view=list');
  const row = page.locator('.place-row').filter({ hasText: 'Delta Saturday Stalls' });
  // The store is written to the browser on its first change, seeded counts included, so open and close once
  // before taking the starting count.
  await row.getByRole('button', { name: /Show details/ }).click();
  await row.getByRole('button', { name: /Hide details/ }).click();
  await expect.poll(async () => (await previewEvents(page)).length).toBeGreaterThan(0);
  const before = total(await previewEvents(page), 'market-01', 'list');
  await row.getByRole('button', { name: /Show details/ }).click();
  await expect(row.getByText('Farmers who sell here')).toBeVisible();
  await expect.poll(async () => total(await previewEvents(page), 'market-01', 'list')).toBe(before + 1);
  await row.getByRole('button', { name: /Hide details/ }).click();
  await page.waitForTimeout(300);
  expect(total(await previewEvents(page), 'market-01', 'list')).toBe(before + 1);

  const pickup = page.locator('.place-row').filter({ hasText: 'Cypress Commons Pickup Shed' });
  const pickupBefore = total(await previewEvents(page), 'pickup-01', 'list');
  await pickup.getByRole('button', { name: /Show details/ }).click();
  await expect.poll(async () => total(await previewEvents(page), 'pickup-01', 'list')).toBe(pickupBefore + 1);

  const event = (await previewEvents(page)).find((e) => e.targetId === 'market-01' && e.surface === 'list')!;
  expect(Object.keys(event).sort()).toEqual(['count', 'day', 'id', 'surface', 'targetId', 'targetKind']);
});

test('DATA-4: the map opens a preview and counts it; the count survives a reload', async ({
  page,
}) => {
  await page.goto('/map?view=map');
  await expect(page.locator('.maplibregl-map')).toBeVisible({ timeout: 20_000 });
  const pin = page.getByRole('button', { name: /Farmers market: Delta Saturday Stalls/ });
  await expect(pin).toBeVisible({ timeout: 20_000 });
  await centreMap(page);
  // Open and close once so the store, seeded counts included, is written to the browser before the starting count.
  await pin.click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await previewEvents(page)).length).toBeGreaterThan(0);
  const before = total(await previewEvents(page), 'market-01', 'map');

  await pin.click();
  const preview = page.getByRole('region', { name: /Details for Delta Saturday Stalls/ });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Farmers who sell here');
  await expect.poll(async () => total(await previewEvents(page), 'market-01', 'map')).toBe(before + 1);

  await page.reload();
  expect(total(await previewEvents(page), 'market-01', 'map')).toBe(before + 1);
});

test('the preview closes with Escape and focus returns to the pin', async ({ page }) => {
  await page.goto('/map?view=map');
  const pin = page.getByRole('button', { name: /Farmers market: Delta Saturday Stalls/ });
  await expect(pin).toBeVisible({ timeout: 20_000 });
  await centreMap(page);
  await pin.click();
  const preview = page.getByRole('region', { name: /Details for Delta Saturday Stalls/ });
  await expect(preview).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(pin).toBeFocused();
});

test('PRIV-1: farm pins carry no address, phone or email and say they sit at the town centre', async ({ page }) => {
  await page.goto('/map?view=map');
  await expect(page.locator('.maplibregl-map')).toBeVisible({ timeout: 20_000 });
  const farmPin = page.getByRole('button', { name: /Pelican Slough Orchard, farm near Lake Village/ });
  await expect(farmPin).toBeVisible({ timeout: 20_000 });
  await centreMap(page);
  await farmPin.click();
  const preview = page.locator('.map-preview');
  await expect(preview).toBeVisible();
  const text = await preview.innerText();
  expect(text).not.toMatch(/\d{3}-\d{3}-\d{4}|@|\d+ \w+ (Road|Street|Lane|Drive)/i);
  expect(text).toMatch(/General location|Shown at the centre|exact location/);
});

test('the markets list is reachable', async ({ page }) => {
  await page.goto('/farmers-markets');
  await expect(page.getByRole('heading', { name: 'Farmers markets', level: 1 })).toBeVisible();
  const cards = page.getByRole('article');
  await expect(cards.first()).toBeVisible();
  if (await page.getByRole('button', { name: 'Menu' }).isVisible()) await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Map', exact: true }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/map/);
});

test('A11Y: no axe violations on the list or the map (colour contrast is checked by the token test)', async ({ page }) => {
  for (const view of ['/map?view=list', '/map']) {
    await page.goto(view);
    await expect(page.locator('.place-row, .maplibregl-map').first()).toBeVisible();
    if (!view.includes('list')) await page.waitForTimeout(1500);
    const results = await new AxeBuilder({ page }).disableRules(['color-contrast']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
});
