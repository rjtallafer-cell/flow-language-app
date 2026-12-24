import { devices, expect, test, type Page } from '@playwright/test';
import { SETS, cardSentence, expectedReady, fakeVoice, holdTime, openApp, pass, speechLog, startCard } from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Sound and listening mode").
// The phone's voice is replaced by a stand-in that records what is said and how long it speaks.

const SHAPES = '● ▲ ■ ◆ ★ ✦ ✚ ◐'.split(' ');

async function soundOn(page: Page) {
  await page.getByRole('button', { name: 'Turn sound on' }).click();
  await page.clock.runFor(2000); // the words dissolve and come back as shapes
  await expect(page.getByTestId('card-view')).toHaveAttribute('data-sound', 'true');
}

async function soundOff(page: Page) {
  await page.getByRole('button', { name: 'Turn sound off' }).click();
  await page.clock.runFor(2000);
  await expect(page.getByTestId('card-view')).toHaveAttribute('data-sound', 'false');
}

/** Whether every word in an area shows as a listening shape (true), or every word as text (false). */
async function allShapes(page: Page, area: ReturnType<Page['getByTestId']>) {
  const words = await area.getByTestId('word').all();
  expect(words.length).toBeGreaterThan(0);
  const shapes = await Promise.all(words.map((w) => w.evaluate((e) => e.classList.contains('tok'))));
  if (shapes.every(Boolean)) return true;
  if (shapes.every((x) => !x)) return false;
  throw new Error('a mix of shapes and text');
}

/** Tap outside the card, back to the feed. */
async function toFeed(page: Page) {
  const vp = page.viewportSize()!;
  await page.touchscreen.tap(vp.width / 2, vp.height - 20);
  await page.clock.runFor(500);
  await expect(page.getByTestId('feed-page').first()).toBeInViewport();
}

async function toStartScreen(page: Page) {
  await page.getByTestId('home').evaluate((f) => f.scrollTo(0, 0));
  await page.clock.runFor(300);
}

test.describe('Sound and listening mode', () => {
  test.beforeEach(async ({ page }) => fakeVoice(page));

  test('When you tap the speaker on the card, then audio starts and the card, feed and start screen all switch to listening', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const { s } = await cardSentence(page);
    expect(await speechLog(page)).toEqual([]);
    await soundOn(page);
    expect((await speechLog(page)).filter((e) => e.type === 'speak').map((e) => e.text)).toEqual([s.text]);
    expect(await allShapes(page, page.getByTestId('sentence'))).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-place', 'listen');
    await toFeed(page);
    expect(await allShapes(page, page.getByTestId('feed-page').first())).toBe(true);
    const feed = await page.getByTestId('feed-page').first();
    const fs = SETS[(await feed.getAttribute('data-set'))!].sentences[Number(await feed.getAttribute('data-sentence'))];
    expect((await speechLog(page)).filter((e) => e.type === 'speak').map((e) => e.text)).toContain(fs.text);
    await toStartScreen(page);
    expect(await allShapes(page, page.getByTestId('preview'))).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-place', 'listen');
  });

  test('When you mute, then every screen returns to text', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await soundOn(page);
    await soundOff(page);
    expect(await allShapes(page, page.getByTestId('sentence'))).toBe(false);
    await expect(page.locator('html')).toHaveAttribute('data-place', 'read');
    const said = (await speechLog(page)).length;
    await toFeed(page);
    expect(await allShapes(page, page.getByTestId('feed-page').first())).toBe(false);
    await toStartScreen(page);
    expect(await allShapes(page, page.getByTestId('preview'))).toBe(false);
    await pass(page, 20_000);
    expect((await speechLog(page)).slice(said).filter((e) => e.type === 'speak')).toEqual([]);
  });

  test('When listening is on, then each sentence’s audio plays fully before the next one, never overlapping', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await soundOn(page);
    await pass(page, 85_000); // well over a minute of listening, untouched
    const log = await speechLog(page);
    expect(log.filter((e) => e.type === 'speak').length).toBeGreaterThan(5);
    expect(log.filter((e) => e.type === 'overlap'), 'never two at once').toEqual([]);
    expect(log.filter((e) => e.type === 'cancel'), 'none cut off by the next sentence').toEqual([]);
  });

  test('When you close and reopen the app, then it opens in the mode you left it in, on the start screen, with nothing playing (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await soundOn(page);
    await page.waitForTimeout(300); // let the save finish
    await page.reload();
    await expect(page.getByTestId('start-screen')).toBeInViewport();
    await expect(page.getByTestId('card-view')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-place', 'listen');
    expect(await allShapes(page, page.getByTestId('preview'))).toBe(true);
    await pass(page, 15_000);
    expect(await speechLog(page)).toEqual([]);
  });

  test('When listening is on, then every word shows as a shape sized by its length (the same shape for the same word everywhere), and tapping a shape still marks the word known (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await soundOn(page);
    const seen = new Map<string, string>();
    const look = async (area: ReturnType<Page['getByTestId']>, words: { word: string }[]) => {
      for (const el of await area.getByTestId('word').all()) {
        const w = words[Number(await el.getAttribute('data-i'))].word;
        const shape = (await el.textContent())!;
        expect(SHAPES).toContain(shape);
        expect(await el.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--n'))).toBe(String(Math.min(w.length, 10)));
        const key = w.toLocaleLowerCase('es');
        if (seen.has(key)) expect(shape, `"${w}" keeps its shape`).toBe(seen.get(key));
        seen.set(key, shape);
      }
    };
    for (let k = 0; k < 4; k++) {
      await look(page.getByTestId('sentence'), (await cardSentence(page)).s.words);
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await page.clock.runFor(400);
    }
    // Tapping a shape marks its word known.
    const first = page.getByTestId('sentence').getByTestId('word').first();
    await first.click();
    await expect(first).toHaveClass(/\bk\b/);
    // The feed uses the same shapes.
    await toFeed(page);
    for (const p of await page.getByTestId('feed-page').all()) {
      const set = SETS[(await p.getAttribute('data-set'))!];
      await look(p, set.sentences[Number(await p.getAttribute('data-sentence'))].words);
    }
  });

  test('When listening is on, then the Check button reads Sound, and Sound stays open 10 seconds: one not-known word stays a yellow shape for your ear, every other new word shows its meaning and spelling above its shape, a small speaker under each shape plays that word slowly, and Replay and Slow buttons replay the sentence (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await soundOn(page);
    await expect(page.getByRole('button', { name: 'Check' })).toHaveCount(0);
    const soundBtn = page.getByRole('button', { name: 'Sound', exact: true });
    await soundBtn.click();
    const view = page.getByTestId('card-view');
    await expect(view).toHaveAttribute('data-checking', 'true');
    const { s, n } = await cardSentence(page);
    const { ready } = expectedReady(s.words, new Set());
    expect(ready.size).toBe(1);
    const words = await page.getByTestId('sentence').getByTestId('word').all();
    for (const el of words) {
      const w = s.words[Number(await el.getAttribute('data-i'))];
      const ear = ready.has(w.lemma);
      expect(await el.evaluate((e) => e.classList.contains('tok'))).toBe(true);
      expect(await el.evaluate((e) => e.classList.contains('t')), `${w.word} yellow only if left to the ear`).toBe(ear);
      const label = el.locator('xpath=preceding-sibling::span[contains(@class,"lb")]');
      if (ear) await expect(label).toHaveText('');
      else await expect(label).toHaveText(`${w.meaning}${w.word}`);
    }
    // Ten seconds.
    await page.clock.runFor(9900);
    await expect(view).toHaveAttribute('data-checking', 'true');
    await expect(view).toHaveAttribute('data-sentence', String(n));
    await page.clock.runFor(200);
    await expect(view).toHaveAttribute('data-checking', 'false');
    // The speakers and replay buttons.
    await soundBtn.click();
    const before = (await speechLog(page)).length;
    await page.getByRole('button', { name: 'Hear word 2' }).click();
    await page.getByRole('button', { name: '▶ Whole sentence' }).click();
    await page.getByRole('button', { name: '▶ Slowly' }).click();
    const said = (await speechLog(page)).slice(before).filter((e) => e.type === 'speak');
    expect(said.map((e) => [e.text, e.rate])).toEqual([
      [s.words[1].word, 0.7],
      [s.text, 0.92],
      [s.text, 0.65],
    ]);
  });

  test('When the network is off, then audio for already-loaded sets still plays', async ({ page, context }) => {
    await openApp(page);
    await context.setOffline(true);
    await startCard(page);
    await holdTime(page);
    const { s } = await cardSentence(page);
    await soundOn(page);
    expect((await speechLog(page)).filter((e) => e.type === 'speak').map((e) => e.text)).toEqual([s.text]);
  });
});

test.describe('Sound on a computer', () => {
  test.use({ viewport: devices['Desktop Chrome'].viewport, userAgent: devices['Desktop Chrome'].userAgent, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  test.beforeEach(async ({ page }) => fakeVoice(page));

  test('When you’re on a computer, then S turns sound on and off (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const view = page.getByTestId('card-view');
    await page.keyboard.press('s');
    await page.clock.runFor(2000);
    await expect(view).toHaveAttribute('data-sound', 'true');
    await page.keyboard.press('s');
    await page.clock.runFor(2000);
    await expect(view).toHaveAttribute('data-sound', 'false');
  });
});
