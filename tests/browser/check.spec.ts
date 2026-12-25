import { devices, expect, test, type Page } from '@playwright/test';
import {
  DEPTH,
  cardSentence,
  cardSet,
  expectedReady,
  holdTime,
  openApp,
  pass,
  openSentence,
  readTable,
  startCard,
} from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Card view, known words, Check and history").

/** For each word on the card: its dictionary form, its classes, and the meaning shown above it (if any). */
async function wordsOnCard(page: Page) {
  const { s } = await cardSentence(page);
  const out = [];
  for (const el of await page.getByTestId('sentence').getByTestId('word').all()) {
    const i = Number(await el.getAttribute('data-i'));
    const cls = (await el.getAttribute('class')) ?? '';
    // Its own meaning sits in a ruby around just this word; a phrase's meaning sits in a ruby around the phrase.
    const meaning = await el.evaluate((e) =>
      e.parentElement?.tagName === 'RUBY' && !e.parentElement.classList.contains('ph') ? e.parentElement.querySelector('rt')?.textContent ?? null : null,
    );
    const phraseMeaning = await el.evaluate((e) => e.closest('ruby.ph')?.querySelector(':scope > rt')?.textContent ?? null);
    out.push({ el, i, w: s.words[i], known: /\bk\b/.test(cls), yellow: /\bt\b/.test(cls), meaning, phraseMeaning });
  }
  return out;
}

/** Check that the card shows exactly what Check promises for these known words. */
async function expectCheckShows(page: Page, known: Set<string>) {
  const { s } = await cardSentence(page);
  const { ready } = expectedReady(s.words, known);
  const needs = (i: number) => !known.has(s.words[i].lemma) && !ready.has(s.words[i].lemma);
  for (const x of await wordsOnCard(page)) {
    const k = known.has(x.w.lemma);
    const phrase = (s.phrases ?? []).find((p) => x.i >= p.start && x.i <= p.end);
    expect(x.known, `${x.w.word} green when known`).toBe(k);
    expect(x.yellow, `${x.w.word} yellow when it's a word to work out`).toBe(!k && ready.has(x.w.lemma));
    if (phrase) {
      // A phrase with a not-known word in it gets one meaning across its words, and its words none of their own.
      let any = false;
      for (let j = phrase.start; j <= phrase.end; j++) any = any || needs(j);
      expect(x.meaning, `${x.w.word} (in “${phrase.text}”) has no meaning of its own`).toBe(null);
      expect(x.phraseMeaning, `“${phrase.text}” meaning across its words`).toBe(any ? phrase.meaning : null);
    } else {
      expect(x.meaning, `${x.w.word} meaning above it`).toBe(needs(x.i) ? x.w.meaning : null);
      expect(x.phraseMeaning).toBe(null);
    }
  }
}

test.describe('Card view: depth label and Check', () => {
  test('When you look at the card, then a depth label at its top left shows four bars and a name set by how much of the sentence you know: under 65% “Catch one word”, from 65% “Gist + targets”, from 85% “Close read”, from 95% “Read it all” (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    const { s } = await cardSentence(page);
    const depth = page.getByTestId('depth');
    // Top left of the card.
    const card = (await page.getByTestId('card').boundingBox())!;
    const box = (await depth.boundingBox())!;
    expect(box.x - card.x).toBeLessThan(card.width * 0.15);
    expect(box.y - card.y).toBeLessThan(card.height * 0.15);
    const known = new Set<string>();
    const expectLabel = async () => {
      const share = s.words.filter((w) => known.has(w.lemma)).length / s.words.length;
      const lv = share >= 0.95 ? 4 : share >= 0.85 ? 3 : share >= 0.65 ? 2 : 1;
      await expect(depth, `${Math.round(share * 100)}% known`).toContainText(DEPTH[lv]);
      await expect(depth.locator('.bars i')).toHaveCount(4);
      await expect(depth.locator('.bars i.on')).toHaveCount(lv);
    };
    await expectLabel();
    // Mark the sentence's words known one by one: the label follows every step from 0% to 100%.
    const seen = new Set<number>();
    for (const w of s.words) {
      if (known.has(w.lemma)) continue;
      const i = s.words.indexOf(w);
      await page.getByTestId('sentence').locator(`[data-i="${i}"]`).click();
      known.add(w.lemma);
      await expectLabel();
      const share = s.words.filter((x) => known.has(x.lemma)).length / s.words.length;
      seen.add(share >= 0.95 ? 4 : share >= 0.85 ? 3 : share >= 0.65 ? 2 : 1);
    }
    expect(seen.has(4)).toBe(true);
  });

  test('When you tap Check, then for 7 seconds the sentence shows its words to work out in yellow (1, 2, 3 or 3 not-known words for the four depths, the most common in the library first), every other not-known word with its English meaning above it, and known words in green, and the sentence doesn’t dim or move on (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const { s, n } = await cardSentence(page);
    // Mark two words known first.
    const known = new Set<string>();
    for (const w of s.words.slice(0, 3)) {
      if (known.size >= 2 || known.has(w.lemma)) continue;
      await page.getByTestId('sentence').locator(`[data-i="${s.words.indexOf(w)}"]`).click();
      known.add(w.lemma);
    }
    // Before Check: no meanings on the card.
    await expect(page.locator('rt')).toHaveCount(0);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'true');
    await expectCheckShows(page, known);
    // Nearly 7 seconds later: still open, same sentence, not dimming.
    await page.clock.runFor(6900);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'true');
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-sentence', String(n));
    await expect(page.getByTestId('sentence')).not.toHaveClass(/leaving/);
    await expectCheckShows(page, known);
    // At 7 seconds it closes by itself.
    await page.clock.runFor(200);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'false');
    await expect(page.locator('rt')).toHaveCount(0);
  });

  test('When you tap Check on a sentence with a phrase in it, then the phrase gets one meaning across its words (as in Flow 2.2)', async ({ page }) => {
    // Supporting test for the Check sentence above: "Le digo que hoy no puedo, pero a lo mejor mañana."
    await openApp(page);
    await openSentence(page, 'es-0006', 4);
    await pass(page, 3000);
    await expect(page.getByTestId('sentence')).toBeVisible();
    await holdTime(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    const { s } = await cardSentence(page);
    expect(s.text).toBe('Le digo que hoy no puedo, pero a lo mejor mañana.');
    await page.getByRole('button', { name: 'Check' }).click();
    await expectCheckShows(page, new Set());
    const maybe = page.locator('ruby.ph').filter({ hasText: 'a lo mejor' });
    await expect(maybe.locator(':scope > rt')).toHaveText('maybe');
    await expect(maybe.getByTestId('word')).toHaveText(['a', 'lo', 'mejor']);
    // One meaning, sitting over the three words together.
    const rt = (await maybe.locator(':scope > rt').boundingBox())!;
    const first = (await maybe.getByTestId('word').first().boundingBox())!;
    const last = (await maybe.getByTestId('word').last().boundingBox())!;
    expect(rt.y + rt.height).toBeLessThanOrEqual(first.y + first.height / 2);
    expect(rt.x + rt.width / 2).toBeGreaterThan(first.x);
    expect(rt.x + rt.width / 2).toBeLessThan(last.x + last.width);
    // Once all three are known, the phrase's meaning is gone.
    for (const w of ['a', 'lo', 'mejor']) await maybe.getByTestId('word').filter({ hasText: new RegExp(`^${w}$`) }).click();
    await expect(page.locator('ruby.ph').filter({ hasText: 'a lo mejor' })).toHaveCount(0);
    await expect(page.locator('.ph').filter({ hasText: 'a lo mejor' }).locator('rt')).toHaveCount(0);
  });

  test('When Check is open and you hold a word, then its meaning shows above it for 3 seconds (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'true');
    const x = (await wordsOnCard(page))[0];
    // Let fonts and the words' entrance finish, so the finger lands on the word itself.
    await page.evaluate(() => document.fonts.ready);
    await x.el.evaluate((e) => Promise.all(e.closest('[data-testid=sentence]')!.getAnimations({ subtree: true }).map((a) => a.finished)));
    const b = (await x.el.boundingBox())!;
    expect(await x.el.evaluate((e, p) => e.contains(document.elementFromPoint(p.x, p.y)), { x: b.x + b.width / 2, y: b.y + b.height / 2 }), 'the press lands on the word').toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
    await page.clock.runFor(600);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const tip = page.getByTestId('tip');
    await expect(tip.locator(':scope')).toContainText(`${x.w.word.toLocaleLowerCase('es')} — ${x.w.meaning}`);
    // Above the word.
    const tb = (await tip.boundingBox())!;
    expect(tb.y + tb.height).toBeLessThanOrEqual(b.y + 2);
    // Holding didn't toggle the word.
    expect((await wordsOnCard(page))[0].known).toBe(false);
    await page.clock.runFor(2700); // 3 s after it appeared (at 0.48 s), minus a little
    await expect(tip).toBeVisible();
    await page.clock.runFor(300);
    await expect(tip).toHaveCount(0);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'true');
  });

  test('When Check is open, then every English meaning stays together, centered over the word or phrase it belongs to, instead of spreading out across it', async ({ page }) => {
    // Measured from the picture itself: the browser reports the full box for a meaning, even when its words are spread out.
    await openApp(page);
    let phrases = 0;
    let first = true;
    for (const [id, n] of [['es-0006', 6], ['es-0006', 0], ['es-0008', 1], ['es-0011', 2]] as const) {
      if (!first) await page.goto('/');
      first = false;
      await openSentence(page, id, n);
      await pass(page, 3000);
      await holdTime(page);
      await page.getByRole('button', { name: 'Pause' }).click();
      await page.getByRole('button', { name: 'Check' }).click();
      const sentence = page.getByTestId('sentence');
      await expect(sentence.locator('rt').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Only the meanings are drawn, in pure red on white; nothing moves.
      await page.addStyleTag({
        content: `* { transition: none !important; animation: none !important; }
          .card, .card * { background: #fff !important; color: transparent !important; box-shadow: none !important; border-color: transparent !important; }
          .card rt { color: #f00 !important; opacity: 1 !important; }`,
      });
      const shot = (await page.screenshot({ scale: 'css' })).toString('base64');
      const found = await sentence.evaluate(async (el, data) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        return [...el.querySelectorAll('rt')].map((rt) => {
          const box = rt.getBoundingClientRect();
          const over = rt.parentElement!.getBoundingClientRect();
          const x0 = Math.floor(Math.min(box.left, over.left));
          const w = Math.ceil(Math.max(box.right, over.right)) - x0;
          const d = g.getImageData(x0, Math.floor(box.top), w, Math.ceil(box.height)).data;
          let left = Infinity;
          let right = -1;
          for (let i = 0; i < d.length; i += 4)
            if (d[i + 1] < 160) {
              const x = (i / 4) % w;
              left = Math.min(left, x);
              right = Math.max(right, x);
            }
          g.font = getComputedStyle(rt).font;
          return { meaning: rt.textContent!, phrase: rt.parentElement!.classList.contains('ph'), drawn: right - left + 1, natural: g.measureText(rt.textContent!).width, off: x0 + (left + right) / 2 - (over.left + over.width / 2) };
        });
      }, shot);
      expect(found.length).toBeGreaterThan(3);
      for (const f of found) {
        if (f.phrase && f.meaning.includes(' ')) phrases++;
        expect(f.drawn, `“${f.meaning}” is drawn`).toBeGreaterThan(f.natural - 6);
        expect(f.drawn, `“${f.meaning}” stays together`).toBeLessThan(f.natural + 4);
        expect(Math.abs(f.off), `“${f.meaning}” is centered`).toBeLessThan(4);
      }
    }
    expect(phrases).toBeGreaterThanOrEqual(5);
  });

  test('When you hold a word in Check, then under the word and its meaning the tip shows its likely grouping, underlined (a small linking word like “la” or “de” goes with the word after it, but a joining word like “y” or “pero” doesn’t), and a phrase with its own meaning shows exactly its own words with that meaning', async ({ page }) => {
    // "De repente sale el sol y la calle se llena de luz." Phrases: "De repente" = suddenly, "se llena de" = fills with.
    await openApp(page);
    await openSentence(page, 'es-0006', 6);
    await pass(page, 3000);
    await expect(page.getByTestId('sentence')).toBeVisible();
    await holdTime(page);
    await page.getByRole('button', { name: 'Pause' }).click();
    const { s } = await cardSentence(page);
    expect(s.text).toBe('De repente sale el sol y la calle se llena de luz.');
    await page.getByRole('button', { name: 'Check' }).click();
    await page.evaluate(() => document.fonts.ready);
    const cdp = await page.context().newCDPSession(page);
    const tip = page.getByTestId('tip');
    const hold = async (i: number) => {
      const el = page.getByTestId('sentence').locator(`[data-i="${i}"]`);
      await el.evaluate((e) => Promise.all(e.closest('[data-testid=sentence]')!.getAnimations({ subtree: true }).map((a) => a.finished)));
      const b = (await el.boundingBox())!;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] });
      await page.clock.runFor(600);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(tip).toBeVisible();
    };
    const underlined = () => page.locator('.ch.lp').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.w')].map((w) => w.textContent).join(' ')));
    // "calle": "la" leans on it, but the joining word "y" doesn't.
    await hold(7);
    await expect(tip).toContainText('calle — street');
    await expect(page.getByTestId('tip-note')).toHaveText('likely grouping: la calle');
    expect(await underlined()).toEqual(['la calle']);
    // "llena": in the phrase "se llena de", so its meaning comes with it.
    await page.clock.runFor(3100);
    await expect(tip).toHaveCount(0);
    expect(await underlined()).toEqual([]);
    await hold(9);
    await expect(tip).toContainText('llena — fills');
    await expect(page.getByTestId('tip-note')).toHaveText('likely grouping: se llena de = fills with');
    expect(await underlined()).toEqual(['se llena de']);
    // "y": a joining word stands alone.
    await page.clock.runFor(3100);
    await hold(5);
    await expect(tip).toHaveText('y — and');
    expect(await underlined()).toEqual([]);
    // "sale": a word on its own has no grouping line.
    await page.clock.runFor(3100);
    await hold(2);
    await expect(tip).toHaveText('sale — comes out');
    await expect(page.getByTestId('tip-note')).toHaveCount(0);
    expect(await underlined()).toEqual([]);
  });

  test('When Check is open and you tap a word, then it turns known or not known as usual, and the check redraws to match (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    await page.getByRole('button', { name: 'Check' }).click();
    const known = new Set<string>();
    await expectCheckShows(page, known);
    // Tap a yellow word: it turns known, and the next most common word becomes the one to work out.
    const yellow = (await wordsOnCard(page)).find((x) => x.yellow)!;
    await yellow.el.click();
    known.add(yellow.w.lemma);
    await expectCheckShows(page, known);
    // Tap a word with a meaning above it: known too.
    const glossed = (await wordsOnCard(page)).find((x) => x.meaning)!;
    await glossed.el.click();
    known.add(glossed.w.lemma);
    await expectCheckShows(page, known);
    // Tap it again: not known, meaning back.
    await page.getByTestId('sentence').locator(`[data-i="${glossed.i}"]`).click();
    known.delete(glossed.w.lemma);
    await expectCheckShows(page, known);
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-checking', 'true');
  });

  test('When a sentence shows, then each of its words counts as met once more, and the count is still there after reopening the app (as in Flow 2.2; used by Familiar strangers)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const set = await cardSet(page);
    const shown = [(await cardSentence(page)).n];
    for (let k = 0; k < 3; k++) {
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await page.clock.runFor(400);
      shown.push((await cardSentence(page)).n);
    }
    const expected = new Map<string, number>();
    for (const n of shown) for (const w of set.sentences[n].words) expected.set(`es:${w.lemma}`, (expected.get(`es:${w.lemma}`) ?? 0) + 1);
    const read = async () => new Map((await readTable<{ id: string; count: number }>(page, 'met')).map((r) => [r.id, r.count]));
    await expect.poll(async () => [...(await read()).entries()].sort()).toEqual([...expected.entries()].sort());
    await page.reload();
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    expect([...(await read()).entries()].sort()).toEqual([...expected.entries()].sort());
  });

  test('When you open a set, then it goes to the top of your recent sets (up to 20), and the sentence you were last on is remembered for that set (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const a = await cardSet(page);
    for (let k = 0; k < 2; k++) {
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await page.clock.runFor(400);
    }
    const nA = (await cardSentence(page)).n;
    // Out to the feed, then into the next set there.
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.clock.runFor(500);
    await page.getByTestId('home').evaluate((f) => f.scrollBy(0, f.clientHeight));
    await page.clock.runFor(500);
    await page.getByTestId('feed-page').nth(1).locator('.fhint').tap();
    await page.clock.runFor(3000);
    const b = await cardSet(page);
    expect(b.id).not.toBe(a.id);
    const nB = (await cardSentence(page)).n;
    // Home, then search: recent sets, most recent first, each at the sentence you were last on.
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    const hits = page.getByTestId('hit');
    await expect(hits.nth(0)).toHaveAttribute('data-set', b.id);
    await expect(hits.nth(0)).toHaveAttribute('data-sentence', String(nB));
    await expect(hits.nth(1)).toHaveAttribute('data-set', a.id);
    await expect(hits.nth(1)).toHaveAttribute('data-sentence', String(nA));
    // Still there after reopening the app.
    await page.reload();
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    await expect(page.getByTestId('hit').nth(0)).toHaveAttribute('data-set', b.id);
    await expect(page.getByTestId('hit').nth(1)).toHaveAttribute('data-sentence', String(nA));
  });
});

test.describe('Card view on a computer: keys', () => {
  test.use({ viewport: devices['Desktop Chrome'].viewport, userAgent: devices['Desktop Chrome'].userAgent, deviceScaleFactor: 1, isMobile: false, hasTouch: false });

  test('When you’re on a computer, then Space opens and closes Check and P pauses and plays (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await startCard(page);
    await holdTime(page);
    const view = page.getByTestId('card-view');
    await page.keyboard.press('Space');
    await expect(view).toHaveAttribute('data-checking', 'true');
    await page.keyboard.press('Space');
    await expect(view).toHaveAttribute('data-checking', 'false');
    await page.keyboard.press('p');
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    const n = await view.getAttribute('data-sentence');
    await pass(page, 60_000);
    await expect(view).toHaveAttribute('data-sentence', n!);
    await page.keyboard.press('p');
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  });
});
