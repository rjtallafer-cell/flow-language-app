import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs for known words, saved in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

test.describe('Known words', () => {
  test('When you tap a word on the card, then it turns known (tap again: not known), and you stay on the set', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.clock.install();
    await page.goto('/');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Pause' }).click(); // hold the sentence for the recording
    const words = page.getByTestId('word');
    // Tap two words: they turn known; tap one again: it isn't.
    await words.nth(1).tap();
    await page.waitForTimeout(500);
    await words.nth(3).tap();
    await expect(words.nth(3)).toHaveClass(/\bk\b/);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proofs/card-known-words.png' });
    await words.nth(1).tap();
    await expect(words.nth(1)).not.toHaveClass(/\bk\b/);
    await page.waitForTimeout(1200);
    await save(page, 'card-known-words');
  });
});
