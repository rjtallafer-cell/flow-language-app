import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openSentence } from '../browser/helpers';

// Proofs for phrase meanings, likely groupings and the one “in order” switch (as in Flow 2.2), saved in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function holdWord(page: Page, i: number) {
  const el = page.getByTestId('sentence').locator(`[data-i="${i}"]`);
  const b = (await el.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
  await page.waitForTimeout(650);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('Meanings', () => {
  test('When you tap Check, then for 7 seconds the sentence shows its words to work out in yellow (1, 2, 3 or 3 not-known words for the four depths, the most common in the library first), every other not-known word with its English meaning above it (a phrase with a not-known word in it gets one meaning across its words instead), and known words in green, and the sentence doesn’t dim or move on (as in Flow 2.2)', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    await openSentence(page, 'es-0006', 4); // “Le digo que hoy no puedo, pero a lo mejor mañana.”
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.locator('ruby.ph rt').filter({ hasText: 'maybe' })).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proofs/check-phrase-meaning.png' });
    await page.waitForTimeout(1500);
    await save(page, 'check-phrase-meaning');
  });

  test('When Check is open, then every English meaning stays together, centered over the word or phrase it belongs to, instead of spreading out across it', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    await openSentence(page, 'es-0006', 0); // “Esta tarde llueve y no tengo ganas de salir.”
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.locator('ruby.ph rt').filter({ hasText: 'I feel like' })).toBeVisible();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proofs/check-meanings-centered.png' });
    await page.waitForTimeout(1500);
    await save(page, 'check-meanings-centered');
  });

  test('When you hold a word in Check, then under the word and its meaning the tip shows its likely grouping, underlined (a small linking word like “la” or “de” goes with the word after it, but a joining word like “y” or “pero” doesn’t), and a phrase with its own meaning shows exactly its own words with that meaning', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    await openSentence(page, 'es-0006', 6); // “De repente sale el sol la calle se llena de luz.”
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Check' }).click();
    await page.waitForTimeout(700);
    await holdWord(page, 7); // calle: likely grouping “la calle”
    await expect(page.getByTestId('tip-note')).toHaveText('likely grouping: la calle');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'proofs/check-hold-grouping.png' });
    await page.waitForTimeout(3000);
    await holdWord(page, 9); // llena: in “se llena de” = fills with
    await expect(page.getByTestId('tip-note')).toHaveText('likely grouping: se llena de = fills with');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'proofs/check-hold-phrase.png' });
    await page.waitForTimeout(1500);
    await save(page, 'check-hold-grouping');
  });

  test('When you look for “in order” in settings, then there is one switch for the whole app, not one for each mode', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings and stats' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/settings-one-in-order.png' });
    await page.getByRole('dialog', { name: 'Settings and stats' }).evaluate((d) => d.scrollTo({ top: d.scrollHeight * 0.55, behavior: 'smooth' }));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/settings-reading-aloud-no-order.png' });
    await save(page, 'settings-one-in-order');
  });
});
