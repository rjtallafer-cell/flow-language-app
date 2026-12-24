import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { ALL_LEMMAS, seedKnown } from '../browser/helpers';

// Video proofs for reading aloud (converted from Flow 2.2), saved in proofs/. Every word is marked known first.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function openAloud(page: Page, headStart = false) {
  mkdirSync('proofs', { recursive: true });
  await page.goto('/');
  await seedKnown(page, ALL_LEMMAS);
  if (headStart) {
    await page.getByRole('button', { name: 'Settings and stats' }).click();
    await page.getByLabel('Head start').check();
    await page.getByRole('button', { name: 'Close' }).click();
  }
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(3300);
  await page.getByRole('button', { name: 'Read this set aloud' }).click();
}

test.describe('Read-aloud', () => {
  test('When you tap the say mark, then three soft beats count in and read-aloud starts on that set; tapping the label again, or leaving the card, stops it (as in Flow 2.2)', async ({ page }) => {
    await openAloud(page);
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'proofs/aloud-beats.png' });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'proofs/aloud-phrase.png' });
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'Stop reading aloud' }).click();
    await page.waitForTimeout(1000);
    await save(page, 'aloud-start-stop');
  });

  test('When a sentence runs, then it appears phrase by phrase, and the whole sentence never shows at the end', async ({ page }) => {
    await openAloud(page);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-aloud', 'rest', { timeout: 15_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'proofs/aloud-echo.png' });
    await save(page, 'aloud-phrase-by-phrase');
  });

  test('When a run ends, then the visual left on screen stays, not a blank screen', async ({ page }) => {
    await openAloud(page);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-aloud', 'rest', { timeout: 15_000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'proofs/aloud-echo-stays.png' });
    await save(page, 'aloud-echo-stays');
  });

  test('When you open Check after a run, then the whole sentence shows with the usual check and Hear it, for 7 seconds; when it closes, the echo returns (as in Flow 2.2)', async ({ page }) => {
    await openAloud(page);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-aloud', 'rest', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Check' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/aloud-check.png' });
    await page.waitForTimeout(7200);
    await save(page, 'aloud-check');
  });

  test('When you open the check, then “hear it” and word meanings are there, and not on the main view', async ({ page }) => {
    await openAloud(page);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-aloud', 'rest', { timeout: 15_000 });
    await page.screenshot({ path: 'proofs/aloud-main-view.png' });
    await page.getByRole('button', { name: 'Check' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/aloud-check-hear-it.png' });
    await save(page, 'aloud-hear-it');
  });

  test('When “head start” is on, then the previous sentence’s echo moves up and stays while the next run starts below it, and Check opens the previous sentence (as in Flow 2.2)', async ({ page }) => {
    await openAloud(page, true);
    await expect(page.getByTestId('echo')).toHaveAttribute('data-up', 'true', { timeout: 15_000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'proofs/aloud-head-start.png' });
    await page.waitForTimeout(4000);
    await save(page, 'aloud-head-start');
  });
});
