import { devices, expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Card view").
// These run at phone size with touch, except the computer check, which uses a desktop browser with a mouse.

interface SetFile {
  id: string;
  sentences: { text: string }[];
}
const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
const SETS: Record<string, SetFile> = Object.fromEntries(
  released.map((id) => [id, JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8'))]),
);

async function pass(page: Page, ms: number) {
  for (let t = 0; t < ms; t += 1000) await page.clock.fastForward(Math.min(1000, ms - t));
}

async function chooseControls(page: Page, label: 'Buttons' | 'Swipe only') {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: label }).click();
  await page.getByRole('button', { name: 'Close' }).click();
}

async function openCard(page: Page, controls?: 'Buttons' | 'Swipe only') {
  await page.clock.install();
  await page.goto('/');
  if (controls) await chooseControls(page, controls);
  await page.getByRole('button', { name: 'Start' }).click();
  await pass(page, 3000); // the title plays first
  await expect(page.getByTestId('sentence')).toBeVisible();
}

const sentence = (page: Page) => page.getByTestId('sentence');
const currentSet = async (page: Page) => SETS[(await page.getByTestId('card-view').getAttribute('data-set'))!];
const cardBox = async (page: Page) => (await page.getByTestId('card').boundingBox())!;

/** A real finger swipe (touch events), from one point to another. */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  const steps = 10;
  for (let k = 1; k <= steps; k++) {
    const p = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.clock.runFor(400); // let the sentence fly off and the next one come in
}

/** Stop the page's clock, so nothing moves on by itself while a swipe is checked. */
async function holdTime(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
}

const swipeLeftAt = (page: Page, y: number) => swipe(page, { x: 300, y }, { x: 120, y });
const swipeRightAt = (page: Page, y: number) => swipe(page, { x: 120, y }, { x: 300, y });

test.describe('Card view: changing sentences', () => {
  test('When you press Pause, then the sentence stays until you press Play, back and next still work, and the 90-second idle pause does not appear', async ({ page }) => {
    await openCard(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(page.getByRole('button', { name: 'Play' })).toHaveAttribute('aria-pressed', 'true');
    const held = (await sentence(page).textContent())!;
    // Five minutes untouched: same sentence, and no idle pause.
    await pass(page, 5 * 60_000);
    await expect(sentence(page)).toHaveText(held);
    await expect(page.getByTestId('idle')).toHaveCount(0);
    // Next and back still work, and the new sentence also stays.
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await expect(sentence(page)).not.toHaveText(held);
    const second = (await sentence(page).textContent())!;
    await pass(page, 2 * 60_000);
    await expect(sentence(page)).toHaveText(second);
    await page.getByRole('button', { name: 'Previous sentence' }).click();
    await expect(sentence(page)).toHaveText(held);
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
    // Play: it moves on again by itself.
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveAttribute('aria-pressed', 'false');
    await pass(page, 30_000);
    await expect(sentence(page)).not.toHaveText(held);
  });

  test('When you’re on a phone with Buttons chosen, then back, Pause and next show above the card on the left', async ({ page }) => {
    await openCard(page); // Buttons is the default
    const card = await cardBox(page);
    const vp = page.viewportSize()!;
    const names = ['Previous sentence', 'Pause', 'Another sentence'];
    const boxes = [];
    for (const name of names) {
      const b = page.getByRole('button', { name, exact: true });
      await expect(b).toBeVisible();
      boxes.push((await b.boundingBox())!);
    }
    // In that order, left to right, starting at the card's left edge, all above the card.
    expect(Math.abs(boxes[0].x - card.x)).toBeLessThan(4);
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    for (const b of boxes) expect(b.y + b.height).toBeLessThanOrEqual(card.y);
    // Left of the screen's right part: the last button ends well before the right edge.
    expect(boxes[2].x + boxes[2].width).toBeLessThan(vp.width * 0.75);
    // Nothing below the card.
    for (const b of boxes) expect(b.y).toBeLessThan(card.y + card.height);
  });

  test('When you’re on a phone with Swipe only chosen, then no buttons show', async ({ page }) => {
    await openCard(page, 'Swipe only');
    await expect(page.getByTestId('controls')).toHaveCount(0);
    for (const name of ['Previous sentence', 'Pause', 'Play', 'Another sentence'])
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    // The only buttons left on the card view are the set title, the way home, and the card's own speaker and Check.
    const names = await page.getByTestId('card-view').getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? b.textContent));
    expect(names.map((n) => (n?.startsWith('About this set') ? 'title' : n)).sort()).toEqual(
      ['Back to the start screen', 'Check', 'Turn sound on', 'title'].sort(),
    );
  });

  test('When you swipe left or right at the top of a phone screen (above the card or on its top fifth), then the sentence changes within the same set, with either choice', async ({ page }) => {
    for (const choice of ['Buttons', 'Swipe only'] as const) {
      await openCard(page, choice);
      await holdTime(page);
      const set = await currentSet(page);
      const texts = set.sentences.map((s) => s.text);
      const card = await cardBox(page);
      const places = { 'above the card': card.y - 24, 'on its top fifth': card.y + card.height * 0.1 };
      for (const [where, y] of Object.entries(places)) {
        const before = (await sentence(page).textContent())!;
        await swipeLeftAt(page, y);
        await expect(sentence(page), `${choice}, swipe left ${where}`).not.toHaveText(before);
        expect(texts).toContain(await sentence(page).textContent());
        await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
        // Swiping right goes back to the one before.
        await swipeRightAt(page, y);
        await expect(sentence(page), `${choice}, swipe right ${where}`).toHaveText(before);
        await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
      }
      // With Buttons, the swipe above the card starts on the buttons' row (even on Pause) and presses nothing.
      if (choice === 'Buttons') await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    }
  });

  test('When you swipe on the sentence or anywhere lower, then the sentence does not change', async ({ page }) => {
    for (const choice of ['Buttons', 'Swipe only'] as const) {
      await openCard(page, choice);
      await holdTime(page);
      // Pause (P), so a short sentence can't move on by itself mid-check; swipes still change sentences while paused.
      await page.keyboard.press('p');
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-paused', 'true');
      const card = await cardBox(page);
      const vp = page.viewportSize()!;
      const s = (await sentence(page).boundingBox())!;
      const places = {
        'on the sentence': s.y + s.height / 2,
        'just under the top fifth': card.y + card.height * 0.25,
        'low on the card': card.y + card.height * 0.9,
        'below the card': Math.min(vp.height - 10, card.y + card.height + 40),
      };
      for (const [where, y] of Object.entries(places)) {
        const before = (await sentence(page).textContent())!;
        await swipeLeftAt(page, y);
        await swipeRightAt(page, y);
        await expect(sentence(page), `${choice}: ${where}`).toHaveText(before);
        // And a swipe there never leaves the set either.
        await expect(page.getByTestId('card-view')).toBeVisible();
      }
    }
  });

  test('When you tap beside the buttons and miss, then you do not leave the set', async ({ page }) => {
    await openCard(page);
    const next = (await page.getByRole('button', { name: 'Another sentence' }).boundingBox())!;
    const pause = (await page.getByRole('button', { name: 'Pause' }).boundingBox())!;
    const vp = page.viewportSize()!;
    const y = next.y + next.height / 2;
    // Just right of next, far right on the same row, and in the gap between Pause and next.
    for (const x of [next.x + next.width + 12, vp.width - 20, (pause.x + pause.width + next.x) / 2]) {
      await page.touchscreen.tap(x, y);
      await expect(page.getByTestId('card-view')).toBeVisible();
    }
  });

  test('When you change between Buttons and Swipe only, then the choice is still there after closing and reopening the app', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('radio', { name: 'Buttons' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: 'Swipe only' }).click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('radio', { name: 'Swipe only' })).toHaveAttribute('aria-checked', 'true');
    // And back again.
    await page.getByRole('radio', { name: 'Buttons' }).click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('radio', { name: 'Buttons' })).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('Card view on a computer', () => {
  // A desktop screen with a mouse (no touch).
  test.use({ viewport: devices['Desktop Chrome'].viewport, userAgent: devices['Desktop Chrome'].userAgent, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

  test('When you’re on a computer, then the buttons sit below the card on the left, and the left and right arrow keys work too', async ({ page }) => {
    await openCard(page);
    const card = await cardBox(page);
    const boxes = [];
    for (const name of ['Previous sentence', 'Pause', 'Another sentence']) {
      const b = page.getByRole('button', { name, exact: true });
      await expect(b).toBeVisible();
      boxes.push((await b.boundingBox())!);
    }
    expect(Math.abs(boxes[0].x - card.x)).toBeLessThan(4);
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    for (const b of boxes) expect(b.y).toBeGreaterThanOrEqual(card.y + card.height);
    expect(boxes[2].x + boxes[2].width).toBeLessThan(card.x + card.width / 2);
    // The computer has no phone choice in settings: the buttons are always there.
    // Arrow keys: right for another sentence, left to go back.
    const set = await currentSet(page);
    const before = (await sentence(page).textContent())!;
    await page.keyboard.press('ArrowRight');
    await expect(sentence(page)).not.toHaveText(before);
    expect(set.sentences.map((s) => s.text)).toContain(await sentence(page).textContent());
    await page.keyboard.press('ArrowLeft');
    await expect(sentence(page)).toHaveText(before);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
  });
});
