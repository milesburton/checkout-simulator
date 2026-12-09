import { expect, test } from '@playwright/test';

/** Anything the page complains about fails the test that was running. */
test.beforeEach(async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`Failed: ${request.url()}`));
  await page.goto('/');
  await page.waitForTimeout(500);
  expect(problems).toEqual([]);
});

test('opens with the simulation running', async ({ page }) => {
  await expect(page).toHaveTitle('Checkout Simulator');
  await expect(page.locator('#run-state')).toHaveText('Running');
  const before = await page.locator('#clock').innerText();
  await page.locator('[data-speed="20"]').click();
  await expect(page.locator('#clock')).not.toHaveText(before);
  await expect(page.locator('#stat-customers')).not.toHaveText('0');
});

test('applies new settings on Reset and runs to the end', async ({ page }) => {
  await page.locator('#event').selectOption({ label: 'Panic buying (Covid-19)' });
  await page.locator('#duration').fill('10');
  await expect(page.locator('#pending')).not.toBeEmpty();
  await page.locator('#reset').click();
  await expect(page.locator('#pending')).toBeEmpty();
  await page.locator('#speed').fill('120');
  await expect(page.locator('#run-state')).toHaveText('Run complete', { timeout: 20_000 });
});

test('shows the version and links to GitHub', async ({ page }) => {
  await expect(page.locator('#build-version')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(page.locator('#build-date')).toHaveText(/^built \d{4}-\d{2}-\d{2}$/);
  await expect(page.locator('#repo-link')).toHaveAttribute(
    'href',
    'https://github.com/milesburton/checkout-simulator',
  );
});

test('fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test('keeps the panel inside its column', async ({ page }) => {
  const { scrollWidth, clientWidth } = await page
    .locator('.panel')
    .evaluate(({ scrollWidth, clientWidth }) => ({ scrollWidth, clientWidth }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
});
