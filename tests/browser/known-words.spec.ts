import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Card view, known words and meanings").
// The page clock is held still, so nothing moves on by itself while a check runs.

interface Word {
  word: string;
  lemma: string;
  meaning: string;
}
interface SetFile {
  id: string;
  sentences: { text: string; words: Word[] }[];
}
const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
const SETS: Record<string, SetFile> = Object.fromEntries(
  released.map((id) => [id, JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8'))]),
);

async function start(page: Page) {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.runFor(3000); // the title plays first
  await expect(page.getByTestId('sentence')).toBeVisible();
}

async function openHeld(page: Page) {
  await page.clock.install();
  await page.goto('/');
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50);
  await start(page);
}

const currentSet = async (page: Page) => SETS[(await page.getByTestId('card-view').getAttribute('data-set'))!];

/** The words now on screen, with their dictionary forms and meanings. */
async function wordsOnScreen(page: Page) {
  const set = await currentSet(page);
  const text = await page.getByTestId('sentence').textContent();
  const sentence = set.sentences.find((s) => s.text === text)!;
  const spans = page.getByTestId('word');
  const n = await spans.count();
  return Array.from({ length: n }, (_, k) => {
    const el = spans.nth(k);
    return { el, info: el.getAttribute('data-i').then((i) => sentence.words[Number(i)]) };
  });
}

async function touchHold(page: Page, x: number, y: number, ms: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.clock.runFor(ms);
  return async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
}

test.describe('Known words and meanings', () => {
  test('When you long-press a word, then its meaning appears, and letting go hides it', async ({ page }) => {
    await openHeld(page);
    const before = await page.getByTestId('sentence').textContent();
    const words = await wordsOnScreen(page);
    for (const k of [0, words.length - 1]) {
      const { el, info } = words[k];
      const w = await info;
      const b = (await el.boundingBox())!;
      const letGo = await touchHold(page, b.x + b.width / 2, b.y + b.height / 2, 700);
      await expect(page.getByTestId('meaning')).toHaveText(`${w.word}: ${w.meaning}`);
      // The meaning sits above the word.
      const m = (await page.getByTestId('meaning').boundingBox())!;
      expect(m.y + m.height).toBeLessThanOrEqual(b.y + 2);
      // While it shows, the sentence stays.
      await page.clock.runFor(10_000);
      await expect(page.getByTestId('sentence')).toHaveText(before!);
      await letGo();
      await expect(page.getByTestId('meaning')).toHaveCount(0);
      // A long press is not a tap: the word did not turn known.
      await expect(el).not.toHaveClass(/\bk\b/);
    }
    // A short press shows nothing.
    const { el } = words[0];
    const b = (await el.boundingBox())!;
    const letGo = await touchHold(page, b.x + b.width / 2, b.y + b.height / 2, 200);
    await expect(page.getByTestId('meaning')).toHaveCount(0);
    await letGo();
  });

  test('When you tap a word on the card, then it turns known (tap again: not known), and you stay on the set', async ({ page }) => {
    await openHeld(page);
    const set = await currentSet(page);
    const before = await page.getByTestId('sentence').textContent();
    const { el } = (await wordsOnScreen(page))[1];
    await el.tap();
    await expect(el).toHaveClass(/\bk\b/);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
    await expect(page.getByTestId('sentence')).toHaveText(before!);
    await el.tap();
    await expect(el).not.toHaveClass(/\bk\b/);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
  });

  test('When you mark a word known, then it shows as known in every set and after closing and reopening the app', async ({ page }) => {
    // A dictionary form that appears in every set.
    const lemmaSets = Object.values(SETS).map((s) => new Set(s.sentences.flatMap((x) => x.words.map((w) => w.lemma))));
    const lemma = [...lemmaSets[0]].find((l) => lemmaSets.every((s) => s.has(l)))!;
    expect(lemma).toBeTruthy();

    await openHeld(page);
    /** Step through the set with next until a sentence with that word shows; return its spans for that word. */
    const findWord = async () => {
      for (let k = 0; k < 40; k++) {
        const hits = [];
        for (const { el, info } of await wordsOnScreen(page)) if ((await info).lemma === lemma) hits.push(el);
        if (hits.length) return hits;
        await page.getByRole('button', { name: 'Another sentence' }).click();
        await page.clock.runFor(500);
      }
      throw new Error(`no sentence with "${lemma}" found`);
    };
    const leave = async () => {
      const vp = page.viewportSize()!;
      await page.touchscreen.tap(vp.width / 2, vp.height - 20); // outside the set
      await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    };

    // Mark it known in the first set.
    const first = await currentSet(page);
    const hits = await findWord();
    await hits[0].tap();
    await expect(hits[0]).toHaveClass(/\bk\b/);

    // Visit every set: the word shows as known in each.
    const seen = new Set([first.id]);
    for (let tries = 0; seen.size < released.length && tries < 60; tries++) {
      await leave();
      await start(page);
      const set = await currentSet(page);
      if (seen.has(set.id)) continue;
      for (const el of await findWord()) await expect(el, `"${lemma}" known in ${set.id}`).toHaveClass(/\bk\b/);
      seen.add(set.id);
    }
    expect(seen.size).toBe(released.length);

    // Close and reopen the app: still known.
    await page.waitForTimeout(300);
    await page.reload();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50);
    await start(page);
    for (const el of await findWord()) await expect(el).toHaveClass(/\bk\b/);
  });
});
