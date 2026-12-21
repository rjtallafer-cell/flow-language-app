import { expect, test } from '@playwright/test';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("App shell").
test.describe('App shell', () => {
  test('When you open the app, then the hello screen says Flow', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Flow');
    await expect(page).toHaveTitle('Flow');
  });

  test('When you open the app, then the phone is offered everything it needs to install it and run it offline', async ({ page, request }) => {
    await page.goto('/');
    // Install details are linked and readable.
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await request.get(new URL(href!, page.url()).toString());
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m.name).toBe('Flow');
    expect(m.display).toBe('standalone');
    for (const icon of m.icons) {
      const img = await request.get(new URL(icon.src, page.url()).toString());
      expect(img.ok(), `icon ${icon.src} loads`).toBe(true);
    }
    // The offline worker installs and takes charge of the page.
    const active = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    expect(active).toBe(true);
  });

  test('When the app has been opened once and the network goes off, then it still opens and says Flow', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Flow');
  });
});
