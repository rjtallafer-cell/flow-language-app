import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs for known words and meanings, saved in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

test.describe('Known words and meanings', () => {
  test('When you long-press a word, then its meaning appears, and letting go hides it', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.clock.install();
    await page.goto('/');
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Pause' }).click(); // hold the sentence for the recording
    const words = page.getByTestId('word');
    // Tap two words: they turn known.
    await words.nth(1).tap();
    await page.waitForTimeout(500);
    await words.nth(3).tap();
    await expect(words.nth(3)).toHaveClass(/\bk\b/);
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'proofs/card-known-words.png' });
    // Hold a word: its meaning shows; let go: it hides.
    const b = (await words.nth(2).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    await expect(page.getByTestId('meaning')).toBeVisible();
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'proofs/card-word-meaning.png' });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByTestId('meaning')).toHaveCount(0);
    await page.waitForTimeout(1200);
    await save(page, 'card-known-words-and-meaning');
  });
});
