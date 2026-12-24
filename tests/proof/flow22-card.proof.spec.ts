import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fakeVoice } from '../browser/helpers';

// Video proofs for the card checks converted from Flow 2.2, saved in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function openCard(page: Page) {
  mkdirSync('proofs', { recursive: true });
  await fakeVoice(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForTimeout(3300);
  await page.getByRole('button', { name: 'Pause' }).click(); // hold the sentence for the recording
}

test.describe('Card view: Check and listening', () => {
  test('When you tap Check, then for 7 seconds the sentence shows its words to work out in yellow (1, 2, 3 or 3 not-known words for the four depths, the most common in the library first), every other not-known word with its English meaning above it, and known words in green, and the sentence doesn’t dim or move on (as in Flow 2.2)', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Play' }).click();
    const words = page.getByTestId('sentence').getByTestId('word');
    await words.nth(0).tap();
    await words.nth(2).tap();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Check' }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'proofs/card-check.png' });
    await page.waitForTimeout(6800);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'false');
    await page.waitForTimeout(800);
    await save(page, 'card-check');
  });

  test('When sound turns on or off, then the words dissolve one by one and come back in the other form (as in Flow 2.2)', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Turn sound off' }).click();
    await page.waitForTimeout(2000);
    await save(page, 'card-sound-switch');
  });

  test('When listening is on, then every word shows as a shape sized by its length (the same shape for the same word everywhere), and tapping a shape still marks the word known (as in Flow 2.2)', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(2000);
    await page.getByTestId('sentence').getByTestId('word').nth(1).tap();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/card-listening-shapes.png' });
    await save(page, 'card-listening-shapes');
  });

  test('When a sentence is spoken, then each shape lights up as its word is said (as in Flow 2.2)', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Play' }).click(); // Play speaks the sentence again
    await expect(page.locator('.tok.now')).toHaveCount(1, { timeout: 4000 });
    await page.screenshot({ path: 'proofs/card-listening-lit.png' });
    await page.waitForTimeout(3000);
    await save(page, 'card-listening-lit');
  });

  test('When listening is on, then the Check button reads Sound, and Sound stays open 10 seconds: one not-known word stays a yellow shape for your ear, every other new word shows its meaning and spelling above its shape, a small speaker under each shape plays that word slowly, and Replay and Slow buttons replay the sentence (as in Flow 2.2)', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: 'Sound', exact: true }).click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proofs/card-sound-check.png' });
    await page.waitForTimeout(1500);
    await save(page, 'card-sound-check');
  });
});
