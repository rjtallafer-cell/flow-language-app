import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs: each one does its check at phone size and saves a screenshot and a short recording in proofs/.
test.describe('App shell', () => {
  test('When you open the app on a phone-size screen, then Flow shows in the middle, with nothing cut off', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Flow');

    // The word sits fully inside the screen, roughly centred.
    const box = (await heading.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(8);
    expect(Math.abs(box.y + box.height / 2 - vp.height / 2)).toBeLessThan(8);

    await page.waitForTimeout(1500); // a short, watchable recording
    await page.screenshot({ path: 'proofs/app-shell-hello.png' });
    const video = page.video();
    await page.context().close();
    await video?.saveAs('proofs/app-shell-hello.webm');
  });
});
