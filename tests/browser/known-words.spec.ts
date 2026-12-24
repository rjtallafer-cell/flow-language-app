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
  test('When you hold or tap a word on the card, then no meaning appears there (meanings live only inside Check)', async ({ page }) => {
    await openHeld(page);
    const set = await currentSet(page);
    const meanings = set.sentences.flatMap((s) => s.words.map((w) => w.meaning));
    const noMeaningShown = async () => {
      const text = await page.getByTestId('card-view').innerText();
      // No tooltip or box, and none of the set's English meanings anywhere on screen
      // (only whole meanings that can't also be Spanish words in the sentence).
      await expect(page.locator('[role=tooltip], [role=status], .tip, rt, ruby')).toHaveCount(0);
      for (const m of meanings) if (m.includes(' ')) expect(text).not.toContain(m);
    };
    // Pause holds the sentence, so the holds below can't outlast its stay.
    await page.getByRole('button', { name: 'Pause' }).click();
    for (const { el } of await wordsOnScreen(page)) {
      const b = (await el.boundingBox())!;
      const letGo = await touchHold(page, b.x + b.width / 2, b.y + b.height / 2, 1500);
      await noMeaningShown();
      await letGo();
      await noMeaningShown();
    }
    const { el } = (await wordsOnScreen(page))[0];
    await el.tap();
    await noMeaningShown();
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
    test.setTimeout(150_000); // it visits every set in the library, one by one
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
    /** Tap outside the set (back to the feed), then step into the next set in the feed. */
    const leave = async () => {
      const vp = page.viewportSize()!;
      await page.touchscreen.tap(vp.width / 2, vp.height - 20); // outside the set
      await page.clock.runFor(500);
      await expect(page.getByTestId('feed-page').first()).toBeInViewport();
      await page.getByTestId('home').evaluate((f) => f.scrollBy(0, f.clientHeight));
      await page.clock.runFor(500);
      const next = page.getByTestId('feed-page').nth(1);
      await expect(next).toBeInViewport();
      await next.locator('.fhint').tap();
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
      await page.clock.runFor(3000); // the title plays first
      await expect(page.getByTestId('sentence')).toBeVisible();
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
