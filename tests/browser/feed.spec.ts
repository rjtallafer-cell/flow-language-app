import { expect, test, type Page } from '@playwright/test';
import { SETS, cardSentence, cardSet, closeSheet, fakeVoice, holdTime, openApp, openSettings, pass, readTable, speechLog, startCard } from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Feed and start screen", "Feed models").

const feed = (page: Page) => page.getByTestId('home');
const pageAt = (page: Page, k: number) => page.getByTestId('feed-page').nth(k);

async function scrollTo(page: Page, y: (f: HTMLElement) => number) {
  await feed(page).evaluate((f, js) => f.scrollTo(0, new Function('f', `return ${js}`)(f)), y.toString().replace(/^\(?f\)?\s*=>\s*/, ''));
  await page.clock.runFor(300);
}

/** Scroll to feed page k (0 is the first page below the start screen). */
async function toFeedPage(page: Page, k: number) {
  await feed(page).evaluate((f, k) => f.scrollTo(0, (f.querySelector('[data-testid=start-screen]') as HTMLElement).offsetHeight + k * f.clientHeight), k);
  await page.clock.runFor(300);
  await expect(pageAt(page, k)).toBeInViewport({ ratio: 0.9 });
}

async function tapOutsideCard(page: Page) {
  const vp = page.viewportSize()!;
  await page.touchscreen.tap(vp.width / 2, vp.height - 20);
  await page.clock.runFor(500);
}

const pageSentence = async (p: ReturnType<Page['getByTestId']>) => {
  const set = SETS[(await p.getAttribute('data-set'))!];
  return set.sentences[Number(await p.getAttribute('data-sentence'))].text;
};

test.describe('Start screen', () => {
  test('When you open the app, then a minimal start screen appears and nothing plays without your permission', async ({ page }) => {
    await fakeVoice(page);
    await openApp(page);
    await expect(page.getByTestId('start-screen')).toBeInViewport();
    await expect(page.getByTestId('card-view')).toHaveCount(0);
    await expect(feed(page)).toHaveAttribute('data-alive', 'false');
    const before = await page.getByTestId('preview-sentence').textContent();
    await pass(page, 30_000);
    await expect(feed(page)).toHaveAttribute('data-alive', 'false');
    await expect(page.getByTestId('preview-sentence')).toHaveText(before!);
    await expect(page.getByTestId('preview')).toHaveCSS('opacity', '0');
    expect(await speechLog(page)).toEqual([]);
  });

  test('When you open the app, then the start screen shows Flow, “Spanish”, a settings icon and a search icon, Start with “scroll a little” under it, and “swipe up for more sets” at the bottom (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    const start = page.getByTestId('start-screen');
    await expect(start.getByRole('heading', { name: 'Flow' })).toBeVisible();
    await expect(start.getByText('Spanish', { exact: true })).toBeVisible();
    await expect(start.getByRole('button', { name: 'Settings and stats' })).toBeVisible();
    await expect(start.getByRole('button', { name: 'Find by what you remember' })).toBeVisible();
    const go = (await start.getByRole('button', { name: 'Start' }).boundingBox())!;
    const hint = (await start.getByText('scroll a little').boundingBox())!;
    expect(hint.y).toBeGreaterThan(go.y);
    expect(go.y).toBeGreaterThan(page.viewportSize()!.height / 2); // below the middle
    await expect(start.getByText('swipe up for more sets')).toBeAttached();
    const handle = (await start.getByText('swipe up for more sets').boundingBox())!;
    expect(handle.y).toBeGreaterThan(go.y);
  });

  test('When the start screen comes alive, then the set’s title and one sentence show behind Start, changing to another of its sentences after each stay (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await scrollTo(page, (f) => f.clientHeight * 0.15);
    await expect(feed(page)).toHaveAttribute('data-alive', 'true');
    const set = SETS[(await page.getByTestId('preview').getAttribute('data-set'))!];
    await expect(page.getByTestId('preview')).toContainText(set.title);
    const texts = set.sentences.map((s) => s.text);
    const seen = [(await page.getByTestId('preview-sentence').textContent())!];
    expect(texts).toContain(seen[0]);
    for (let k = 0; k < 4; k++) {
      const before = seen[seen.length - 1];
      // At most the longest stay (1.8 s + 0.42 s a word, × 1.45, at pace 0.9) plus the fade.
      const words = before.match(/\p{L}+/gu)!.length;
      const max = ((1800 + 420 * words) * 1.45) / 0.9 + 400;
      for (let t = 0; t < max && (await page.getByTestId('preview-sentence').textContent()) === before; t += 500) await page.clock.fastForward(500);
      const now = (await page.getByTestId('preview-sentence').textContent())!;
      expect(now, 'a different sentence').not.toBe(before);
      expect(texts, 'from the same set').toContain(now);
      seen.push(now);
    }
  });

  test('When you tap Start, then you go to the single-set card view', async ({ page }) => {
    await openApp(page);
    const set = await page.getByTestId('preview').getAttribute('data-set');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByTestId('card-view')).toBeVisible();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set!);
  });

  test('When you return to the start screen, then the set you left waits behind Start (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    // Move into another set via the feed, then go home.
    await tapOutsideCard(page);
    await toFeedPage(page, 1);
    await pageAt(page, 1).locator('.fhint').tap();
    await page.clock.runFor(3000);
    const set = await cardSet(page);
    const { n } = await cardSentence(page);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.getByTestId('start-screen')).toBeInViewport();
    await expect(page.getByTestId('preview')).toHaveAttribute('data-set', set.id);
    await expect(page.getByTestId('preview-sentence')).toHaveText(set.sentences[n].text);
  });
});

test.describe('Feed', () => {
  test('When you swipe up from the start screen, then the set feed comes up from below it (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await expect(pageAt(page, 0)).not.toBeInViewport();
    await page.getByText('swipe up for more sets').click();
    await page.clock.runFor(1500);
    await expect(pageAt(page, 0)).toBeInViewport({ ratio: 0.9 });
    await expect(page.getByTestId('start-screen')).not.toBeInViewport({ ratio: 0.01 });
  });

  test('When a feed page shows, then it has the set’s title (shown on tap or hover at the top), one sentence, and “Tap a word you know · tap elsewhere to step in” (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await toFeedPage(page, 0);
    const p = pageAt(page, 0);
    const set = SETS[(await p.getAttribute('data-set'))!];
    await expect(p.getByTestId('feed-sentence')).toHaveText(await pageSentence(p));
    await expect(p.getByText('Tap a word you know · tap elsewhere to step in')).toBeVisible();
    const title = p.locator('.tt2');
    await expect(title).toHaveText(set.title);
    await expect(title).toHaveCSS('opacity', '0');
    await page.touchscreen.tap(page.viewportSize()!.width / 2, 20); // the top edge
    await page.clock.runFor(500);
    await expect(title).toHaveCSS('opacity', '1');
    await expect(page.getByTestId('card-view')).toHaveCount(0); // a tap at the top doesn't step in
    await page.clock.runFor(3000);
    await expect(title).toHaveCSS('opacity', '0');
  });

  test('When a feed page stays on screen, then its sentence changes to another sentence of the same set after each stay, until 90 seconds pass with no touch (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await toFeedPage(page, 0);
    const p = pageAt(page, 0);
    const set = SETS[(await p.getAttribute('data-set'))!];
    const texts = set.sentences.map((s) => s.text);
    let changes = 0;
    let last = await pageSentence(p);
    for (let t = 0; t < 85_000; t += 500) {
      await page.clock.fastForward(500);
      const now = await pageSentence(p);
      if (now !== last) {
        expect(texts).toContain(now);
        changes++;
        last = now;
      }
    }
    expect(changes).toBeGreaterThanOrEqual(5);
    // After 90 seconds with no touch it holds still.
    await pass(page, 7000);
    const held = await pageSentence(p);
    await pass(page, 60_000);
    expect(await pageSentence(p)).toBe(held);
  });

  test('When you tap a word in the feed, then it toggles known or unknown, and the change shows everywhere', async ({ page }) => {
    await openApp(page);
    await toFeedPage(page, 0);
    await holdTime(page);
    const p = pageAt(page, 0);
    const set = SETS[(await p.getAttribute('data-set'))!];
    const n = Number(await p.getAttribute('data-sentence'));
    const word = p.getByTestId('word').first();
    const wi = Number(await word.getAttribute('data-i'));
    const lemma = set.sentences[n].words[wi].lemma;
    await word.tap();
    await expect(word).toHaveClass(/\bk\b/);
    await expect(page.getByTestId('card-view')).toHaveCount(0); // a word tap doesn't step in
    expect((await readTable<{ id: string }>(page, 'known')).map((r) => r.id)).toContain(`es:${lemma}`);
    // Every other place the word shows in the feed is known too, and on the card.
    for (const q of await page.getByTestId('feed-page').all()) {
      const s = SETS[(await q.getAttribute('data-set'))!].sentences[Number(await q.getAttribute('data-sentence'))];
      for (const el of await q.getByTestId('word').all())
        if (s.words[Number(await el.getAttribute('data-i'))].lemma === lemma) await expect(el).toHaveClass(/\bk\b/);
    }
    await p.locator('.fhint').tap();
    await page.clock.runFor(3000);
    const card = page.getByTestId('sentence').locator(`[data-i="${wi}"]`);
    await expect(card).toHaveClass(/\bk\b/);
    // And back: tap again in the feed, not known.
    await tapOutsideCard(page);
    const again = pageAt(page, 0).locator(`[data-i="${wi}"]`);
    await expect(again).toHaveClass(/\bk\b/);
    await again.tap();
    await expect(again).not.toHaveClass(/\bk\b/);
    expect((await readTable<{ id: string }>(page, 'known')).map((r) => r.id)).not.toContain(`es:${lemma}`);
  });

  test('When you tap a feed page away from its words, then that set opens on the card at the sentence you saw (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await toFeedPage(page, 1);
    await holdTime(page);
    const p = pageAt(page, 1);
    const id = (await p.getAttribute('data-set'))!;
    const text = await pageSentence(p);
    await p.locator('.fhint').tap();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', id);
    await page.clock.runFor(3000); // the title plays first
    await expect(page.getByTestId('sentence')).toHaveText(text);
  });

  test('When you tap outside the set, then you return to the set feed', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await tapOutsideCard(page);
    await expect(page.getByTestId('card-view')).toHaveCount(0);
    await expect(pageAt(page, 0)).toBeInViewport({ ratio: 0.9 });
  });

  test('When you tap outside the card, then the card sinks back and the feed shows that set first (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await page.clock.runFor(400);
    const set = await cardSet(page);
    const { s } = await cardSentence(page);
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.clock.runFor(100);
    await expect(page.getByTestId('outside')).toHaveClass(/\bsink\b/); // sinking
    await page.clock.runFor(400);
    await expect(page.getByTestId('card-view')).toHaveCount(0);
    await expect(pageAt(page, 0)).toBeInViewport({ ratio: 0.9 });
    await expect(pageAt(page, 0)).toHaveAttribute('data-set', set.id);
    await expect(pageAt(page, 0).getByTestId('feed-sentence')).toHaveText(s.text);
  });

  test('When the card is open, then a small home button (and Escape on a computer) asks “Back to the start screen?” with Stay and Go (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const set = await cardSet(page);
    for (const how of ['button', 'Escape'] as const) {
      if (how === 'button') await page.getByRole('button', { name: 'Back to the start screen' }).click();
      else await page.keyboard.press('Escape');
      const dlg = page.getByRole('dialog', { name: 'Back to the start screen?' });
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText('The set you\'re on will be waiting there.');
      // Nothing moves on while it asks.
      const n = await page.getByTestId('card-view').getAttribute('data-sentence');
      await pass(page, 30_000);
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-sentence', n!);
      await dlg.getByRole('button', { name: 'Stay' }).click();
      await expect(dlg).toHaveCount(0);
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
    }
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.getByTestId('start-screen')).toBeInViewport();
    await expect(page.getByTestId('card-view')).toHaveCount(0);
  });

  test('When the idle screen shows its dashboard button, then going to the dashboard asks for confirmation, and tapping elsewhere continues', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await pass(page, 91_000);
    const idle = page.getByTestId('idle');
    await expect(idle).toBeVisible();
    await idle.getByRole('button', { name: 'Start screen' }).click();
    await expect(page.getByRole('dialog', { name: 'Back to the start screen?' })).toBeVisible();
    await page.getByRole('button', { name: 'Stay' }).click();
    await expect(idle).toBeVisible(); // still paused: only a tap resumes
    await idle.click({ position: { x: 20, y: 20 } });
    await expect(idle).toHaveCount(0);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-phase', 'sentence');
  });
});

test.describe('Search', () => {
  test('When you open search, then recent sets show first, with “see more”', async ({ page }) => {
    // Only three sets are released so far, so all of them fit and “See more” (for more than four) can't show yet.
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const a = await cardSet(page);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    const dlg = page.getByRole('dialog', { name: 'Find by what you remember' });
    await expect(dlg.getByText('Recent sets')).toBeVisible();
    await expect(dlg.getByTestId('hit')).toHaveCount(1);
    await expect(dlg.getByTestId('hit').first()).toHaveAttribute('data-set', a.id);
    await expect(dlg.getByRole('button', { name: 'See more' })).toHaveCount(0);
  });

  test('When you type two or more letters in search, then up to 6 sentences show whose Spanish contains them (accents ignored), or, from three letters, whose English meaning starts with them; tapping one opens its set at that sentence (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    const q = page.getByRole('searchbox');
    const deacc = (s: string) => s.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '');
    const all = Object.values(SETS).flatMap((set) => set.sentences.map((s, n) => ({ set, s, n })));
    const expectHits = async (typed: string, match: (x: (typeof all)[number]) => boolean) => {
      await q.fill(typed);
      const want = all.filter(match).slice(0, 6).map((x) => `${x.set.id}:${x.n}`);
      const got = await page.getByTestId('hit').evaluateAll((hs) => hs.map((h) => `${h.getAttribute('data-set')}:${h.getAttribute('data-sentence')}`));
      expect(got.sort(), `hits for "${typed}"`).toEqual(want.sort());
      return want;
    };
    // One letter: nothing yet.
    await q.fill('c');
    await expect(page.getByTestId('hit')).toHaveCount(0);
    // Spanish, with and without accents: a word with an accent typed plainly still matches.
    const accented = all.flatMap((x) => x.s.words).find((w) => /[áéíóú]/.test(w.word))!;
    const plain = deacc(accented.word);
    expect((await expectHits(plain, (x) => deacc(x.s.text).includes(plain))).length).toBeGreaterThan(0);
    // English meaning, from three letters.
    const meaning = all[0].s.words.find((w) => /^[a-z]{4,}/.test(w.meaning))!.meaning.match(/^[a-z]+/)![0].slice(0, 4);
    const enMatch = (x: (typeof all)[number]) =>
      deacc(x.s.text).includes(meaning) || x.s.words.some((w) => deacc(w.meaning).split(/[^a-z']+/).some((p) => p.startsWith(meaning)));
    expect((await expectHits(meaning, enMatch)).length).toBeGreaterThan(0);
    // Two common letters: capped at six.
    await q.fill('de');
    await expect(page.getByTestId('hit')).toHaveCount(Math.min(6, all.filter((x) => deacc(x.s.text).includes('de')).length));
    // Nothing.
    await q.fill('zzqx');
    await expect(page.getByText('Nothing matches that yet.')).toBeVisible();
    // Tap a hit: that set opens at that sentence.
    await q.fill(plain);
    const hit = page.getByTestId('hit').first();
    const id = (await hit.getAttribute('data-set'))!;
    const n = Number(await hit.getAttribute('data-sentence'));
    await hit.click();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', id);
    await pass(page, 3000);
    await expect(page.getByTestId('sentence')).toHaveText(SETS[id].sentences[n].text);
  });
});

test.describe('Feed models', () => {
  test('When you have never chosen a model, then the default model is used', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await expect(page.getByRole('radio', { name: 'Nearby' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'false');
  });

  test('When a model is chosen in settings, then there are no sliders or tweaks, only the choice of model', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    const group = page.locator('.grp').filter({ has: page.getByRole('radiogroup', { name: 'How sets are picked' }) });
    await expect(group.getByRole('radio')).toHaveCount(2);
    // The group's only other control is the app-wide “Sentences in order” switch (placed here as in Flow 2.2),
    // which isn't part of any model; no sliders, and nothing that tunes a model, for either model.
    for (const model of ['Nearby', 'Random']) {
      await group.getByRole('radio', { name: model }).click();
      await expect(group.locator('input')).toHaveCount(1);
      await expect(group.getByLabel('Sentences in order')).toHaveCount(1);
      await expect(group.getByRole('slider')).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: 'Settings and stats' }).getByRole('slider')).toHaveCount(2); // pace and “Offer it once”, elsewhere
    }
  });

  test('When you switch models, then the feed changes on the next sets, and your history is untouched', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await page.clock.runFor(400);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForTimeout(300);
    const visits = await readTable(page, 'visits');
    const met = await readTable(page, 'met');
    const known = await readTable(page, 'known');
    await openSettings(page);
    await page.getByRole('radio', { name: 'Random' }).click();
    await expect(page.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'true');
    await closeSheet(page);
    await page.waitForTimeout(300);
    expect((await readTable<{ key: string; value: unknown }>(page, 'settings')).find((r) => r.key === 'pick')?.value).toBe('rand');
    expect(await readTable(page, 'visits')).toEqual(visits);
    expect(await readTable(page, 'met')).toEqual(met);
    expect(await readTable(page, 'known')).toEqual(known);
    // The feed below is built afresh with the new way of picking, and still works.
    await toFeedPage(page, 0);
    await expect(pageAt(page, 0).getByTestId('feed-sentence')).not.toBeEmpty();
    await page.reload();
    await openSettings(page);
    await expect(page.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'true');
  });

  test('When you use any model, then the app never suggests or reminds you to switch', async ({ page }) => {
    await openApp(page);
    const nudge = /\b(nearby|random|switch|try)\b/i;
    const visibleText = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    expect(await visibleText()).not.toMatch(nudge);
    await startCard(page);
    await pass(page, 30_000);
    expect(await visibleText()).not.toMatch(nudge);
    await tapOutsideCard(page);
    for (let k = 0; k < 3; k++) {
      await toFeedPage(page, k);
      expect(await visibleText()).not.toMatch(nudge);
    }
  });
});
