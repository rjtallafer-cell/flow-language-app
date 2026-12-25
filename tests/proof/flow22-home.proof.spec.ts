import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fakeVoice } from '../browser/helpers';

// Video proofs for the start screen, feed, search, settings and stats converted from Flow 2.2, saved in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function open(page: Page) {
  mkdirSync('proofs', { recursive: true });
  await fakeVoice(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
}

/** A real finger swipe up on the screen. */
async function swipeUp(page: Page, distance: number) {
  const vp = page.viewportSize()!;
  const cdp = await page.context().newCDPSession(page);
  const x = vp.width / 2;
  const y0 = vp.height * 0.8;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let k = 1; k <= 10; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 - (distance * k) / 10 }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('Start screen and feed', () => {
  test('When you open the app, then a minimal start screen appears and nothing plays without your permission', async ({ page }) => {
    await open(page);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'proofs/start-screen.png' });
    await save(page, 'start-screen');
  });

  test('When the Start button scrolls to the middle, then the screen behind it comes alive playing the set, with no card', async ({ page }) => {
    await open(page);
    await page.waitForTimeout(800);
    await swipeUp(page, 140);
    await page.waitForTimeout(1200);
    await expect(page.getByTestId('home')).toHaveAttribute('data-alive', 'true');
    await page.screenshot({ path: 'proofs/start-screen-alive.png' });
    await page.waitForTimeout(9000); // the sentence behind Start changes
    await save(page, 'start-screen-alive');
  });

  test('When you scroll the feed, then it moves only when you scroll, one set per swipe, and snaps cleanly', async ({ page }) => {
    await open(page);
    await page.getByText('swipe up for more sets').click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/feed-page.png' });
    for (let k = 0; k < 3; k++) {
      await swipeUp(page, 300);
      await page.waitForTimeout(1200);
    }
    await save(page, 'feed-scroll');
  });

  test('When you tap outside the card, then the card sinks back and the feed shows that set first (as in Flow 2.2)', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3500);
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'proofs/card-back-to-feed.png' });
    await save(page, 'card-back-to-feed');
  });

  test('When you tap the speaker on the card, then audio starts and the card, feed and start screen all switch to listening', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(2200);
    await page.screenshot({ path: 'proofs/listening-card.png' });
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/listening-feed.png' });
    await page.getByTestId('home').evaluate((f) => f.scrollTo({ top: f.clientHeight * 0.26, behavior: 'smooth' }));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'proofs/listening-start-screen.png' });
    await save(page, 'listening-everywhere');
  });

  test('When you mute, then every screen returns to text', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Turn sound off' }).click();
    await page.waitForTimeout(2000);
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/muted-feed.png' });
    await save(page, 'muted-everywhere');
  });

  test('When you open search, then recent sets show first, with “see more”', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/search-recent.png' });
    await page.getByRole('searchbox').fill('casa');
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/search-typed.png' });
    await save(page, 'search');
  });

  test('When you open settings, then it has two tabs, Settings and Stats; Settings shows: Sound (on or off, switched on the card), How sets are picked (Nearby or Random), Sentences in order, Known words (count, Add common words, Clear all), Reading (language, voice, pace), Reading aloud (offer at a percent known, Head start), and How it works (as in Flow 2.2)', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Settings and stats' }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'proofs/settings.png' });
    await page.getByRole('dialog', { name: 'Settings and stats' }).evaluate((d) => d.scrollTo({ top: d.scrollHeight, behavior: 'smooth' }));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/settings-bottom.png' });
    await save(page, 'settings');
  });

  test('When you open Stats, then the numbers are blurred; tapping one shows the disclaimer with Not now and I understand, and only I understand unblurs them (as in Flow 2.2)', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Settings and stats' }).click();
    await page.getByRole('button', { name: 'Add common words' }).click();
    await page.getByRole('button', { name: 'Add them' }).click();
    await page.getByRole('tab', { name: 'Stats' }).click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/stats-blurred.png' });
    await page.getByTestId('pct').first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'proofs/stats-disclaimer.png' });
    await page.getByRole('button', { name: 'I understand' }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'proofs/stats-shown.png' });
    await save(page, 'stats');
  });
});
