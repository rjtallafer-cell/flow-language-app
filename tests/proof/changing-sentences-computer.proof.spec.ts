import { devices, expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proof for the computer layout: saves a screenshot and a short recording in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function openCard(page: Page) {
  mkdirSync('proofs', { recursive: true });
  await page.goto('/');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(3300);
  await expect(page.getByTestId('sentence')).toBeVisible();
}

// A desktop screen with a mouse (no touch), recorded at its own size.
test.use({
  viewport: devices['Desktop Chrome'].viewport,
  userAgent: devices['Desktop Chrome'].userAgent,
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
  video: { mode: 'on', size: devices['Desktop Chrome'].viewport },
});

test.describe('Changing sentences on a computer', () => {
  test('When you’re on a computer, then the buttons sit below the card on the left, and the left and right arrow keys work too', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.screenshot({ path: 'proofs/card-computer-buttons.png' });
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1000);
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(1200);
    await save(page, 'card-computer-buttons');
  });
});
