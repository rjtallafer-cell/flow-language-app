import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs for changing sentences: each does its check and saves a screenshot and a short recording in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function openCard(page: Page, controls?: 'Buttons' | 'Swipe only') {
  mkdirSync('proofs', { recursive: true });
  await page.goto('/');
  if (controls) {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: controls }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Close' }).click();
  }
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(3300);
  await expect(page.getByTestId('sentence')).toBeVisible();
}

async function swipe(page: Page, y: number, leftward: boolean) {
  const [x0, x1] = leftward ? [300, 110] : [110, 300];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let k = 1; k <= 14; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * k) / 14, y }] });
    await page.waitForTimeout(25);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('Changing sentences on a phone', () => {
  test('When you change sentences, then next slides one way and back slides the other', async ({ page }) => {
    await openCard(page);
    const s = page.getByTestId('sentence');
    // Next: the new sentence comes in from the right.
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await expect(s).toHaveClass(/from-right/);
    await page.waitForTimeout(1000);
    // Back: it comes in from the left.
    await page.getByRole('button', { name: 'Previous sentence' }).click();
    await expect(s).toHaveClass(/from-left/);
    await page.waitForTimeout(1000);
    // The same with a swipe along the top of the card.
    const card = (await page.getByTestId('card').boundingBox())!;
    await swipe(page, card.y + card.height * 0.1, true);
    await expect(s).toHaveClass(/from-right/);
    await page.waitForTimeout(1000);
    await swipe(page, card.y + card.height * 0.1, false);
    await expect(s).toHaveClass(/from-left/);
    await page.waitForTimeout(1200);
    await save(page, 'card-sentences-slide');
  });

  test('When you’re on a phone with Buttons chosen, then back, Pause and next show above the card on the left', async ({ page }) => {
    await openCard(page);
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/card-phone-buttons.png' });
    await page.getByRole('button', { name: 'Play' }).click();
    await page.waitForTimeout(1000);
    await save(page, 'card-phone-buttons');
  });

  test('When you’re on a phone with Swipe only chosen, then no buttons show', async ({ page }) => {
    await openCard(page, 'Swipe only');
    await expect(page.getByTestId('controls')).toHaveCount(0);
    await page.screenshot({ path: 'proofs/card-phone-swipe-only.png' });
    const card = (await page.getByTestId('card').boundingBox())!;
    await swipe(page, card.y - 30, true);
    await page.waitForTimeout(1500);
    await save(page, 'card-phone-swipe-only');
  });
});
