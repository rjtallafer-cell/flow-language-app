import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs: each one does its check at phone size and saves a screenshot and a short recording in proofs/.
test.describe('App shell', () => {
  test('When you open the app on a phone-size screen, then the start screen shows Flow at the top, with nothing cut off', async ({ page }) => {
    mkdirSync('proofs', { recursive: true });
    await page.goto('/');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Flow');

    // The word sits fully inside the screen, at the top (as in Flow 2.2), and so do the start screen's controls.
    const vp = page.viewportSize()!;
    for (const el of [heading, page.getByRole('button', { name: 'Settings and stats' }), page.getByRole('button', { name: 'Find by what you remember' }), page.getByRole('button', { name: 'Start' })]) {
      const b = (await el.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
    }
    const box = (await heading.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(vp.height * 0.15);

    await page.waitForTimeout(1500); // a short, watchable recording
    await page.screenshot({ path: 'proofs/app-shell-hello.png' });
    const video = page.video();
    await page.context().close();
    await video?.saveAs('proofs/app-shell-hello.webm');
  });
});
