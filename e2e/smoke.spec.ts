import { expect, test, type Page } from '@playwright/test';

async function currentTick(page: Page): Promise<number> {
  return Number(await page.getByTestId('day').getAttribute('data-tick'));
}

test('opens straight into a moving village without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByText('50 villagers')).toBeVisible();

  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  // The canvas fills the viewport once React Three Fiber has measured it.
  await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(1440);
  expect((await canvas.boundingBox())?.height).toBe(900);

  const before = await currentTick(page);
  await expect.poll(() => currentTick(page)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('Space pauses and resumes the world', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(0);

  await page.locator('canvas').click({ position: { x: 20, y: 880 } }); // focus the page, away from villagers
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  // A snapshot already in flight when Space is pressed may still arrive.
  await page.waitForTimeout(250);
  const frozen = await currentTick(page);
  await page.waitForTimeout(800);
  expect(await currentTick(page)).toBe(frozen);

  await page.keyboard.press('Space');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(frozen);
});

test('a seed in the URL is used', async ({ page }) => {
  await page.goto('/?seed=dry-summer');
  await expect(page.getByText('Seed “dry-summer”')).toBeVisible();
});
