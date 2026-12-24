import { expect, test, type Page } from '@playwright/test';
import {
  ALL_LEMMAS,
  SET_LIST,
  cardSentence,
  closeSheet,
  fakeVoice,
  holdTime,
  openApp,
  openSettings,
  seedKnown,
  speechLog,
  startCard,
} from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Read-aloud", "Card view").
// Every word is marked known first, so every set passes the say mark's threshold.

const view = (page: Page) => page.getByTestId('card-view');
const wordsOf = (t: string) => t.match(/\p{L}+/gu)!;

async function openAloudReady(page: Page) {
  await openApp(page);
  await seedKnown(page, ALL_LEMMAS);
  await startCard(page);
  await holdTime(page);
}

async function startAloud(page: Page) {
  await page.getByRole('button', { name: 'Read this set aloud' }).click();
  await expect(view(page)).toHaveAttribute('data-aloud', 'count');
}

/** Step the clock in small steps until the run reaches `phase`, calling `each` on every step. */
async function stepUntil(page: Page, phase: string, each: () => Promise<void> = async () => {}, max = 30_000) {
  for (let t = 0; t < max; t += 50) {
    if ((await view(page).getAttribute('data-aloud')) === phase) return;
    await page.clock.runFor(50);
    await each();
  }
  throw new Error(`never reached ${phase}`);
}

test.describe('Read-aloud', () => {
  test('When you tap the say mark, then three soft beats count in and read-aloud starts on that set; tapping the label again, or leaving the card, stops it (as in Flow 2.2)', async ({ page }) => {
    await openAloudReady(page);
    const set = await view(page).getAttribute('data-set');
    await startAloud(page);
    await expect(page.getByTestId('beats').locator('i')).toHaveCount(3);
    await page.clock.runFor(1600);
    await expect(view(page)).toHaveAttribute('data-aloud', 'count');
    await page.clock.runFor(200);
    await expect(view(page)).toHaveAttribute('data-aloud', 'run');
    await expect(view(page)).toHaveAttribute('data-set', set!);
    // Tap the label again: it stops.
    await page.getByRole('button', { name: 'Stop reading aloud' }).click();
    await expect(view(page)).toHaveAttribute('data-aloud', 'off');
    await expect(page.getByTestId('sentence')).toBeVisible();
    // Start again, then leave the card: it stops.
    await startAloud(page);
    const vp = page.viewportSize()!;
    await page.touchscreen.tap(vp.width / 2, vp.height - 20);
    await page.clock.runFor(500);
    await expect(view(page)).toHaveCount(0);
    await page.getByTestId('feed-page').first().locator('.fhint').tap();
    await page.clock.runFor(3000);
    await expect(view(page)).toHaveAttribute('data-aloud', 'off');
  });

  test('When read-aloud starts with sound on, then sound turns off first, since you are the voice (as in Flow 2.2)', async ({ page }) => {
    await fakeVoice(page);
    await openAloudReady(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.clock.runFor(2000);
    await expect(view(page)).toHaveAttribute('data-sound', 'true');
    await startAloud(page);
    await expect(view(page)).toHaveAttribute('data-sound', 'false');
    const said = (await speechLog(page)).length;
    await page.clock.runFor(8000);
    expect((await speechLog(page)).slice(said).filter((e) => e.type === 'speak')).toEqual([]);
  });

  test('When a sentence runs, then it appears phrase by phrase, and the whole sentence never shows at the end', async ({ page }) => {
    await openAloudReady(page);
    await startAloud(page);
    await page.clock.runFor(1700);
    // Make sure the sentence is long enough to need more than one phrase.
    for (let k = 0; k < 10 && wordsOf((await cardSentence(page)).s.text).length <= 4; k++)
      await page.getByRole('button', { name: 'Another sentence' }).click();
    const { s } = await cardSentence(page);
    const whole = wordsOf(s.text).join(' ');
    const phrases: string[] = [];
    await stepUntil(page, 'rest', async () => {
      const shown = ((await page.getByTestId('phrase').textContent()) ?? '').trim();
      if (shown && (await page.getByTestId('phrase').evaluate((e) => !e.classList.contains('out')))) {
        expect(wordsOf(shown).join(' '), 'never the whole sentence at once').not.toBe(whole);
        if (phrases[phrases.length - 1] !== shown) phrases.push(shown);
      }
      await expect(page.getByTestId('sentence')).toBeHidden();
    });
    // Phrase by phrase, in order, every word once.
    expect(phrases.length).toBeGreaterThan(1);
    expect(phrases.flatMap(wordsOf).join(' ')).toBe(whole);
    // At the end: no sentence, only the echo.
    await expect(page.getByTestId('sentence')).toBeHidden();
    await expect(page.getByTestId('phrase')).toHaveClass(/\bout\b/);
    await expect(page.getByTestId('echo')).toHaveAttribute('data-on', 'true');
  });

  test('When a run ends, then the visual left on screen stays, not a blank screen', async ({ page }) => {
    await openAloudReady(page);
    await startAloud(page);
    await stepUntil(page, 'rest');
    const { s } = await cardSentence(page);
    const echo = page.getByTestId('echo');
    await expect(echo).toBeVisible();
    await expect(echo.locator('i')).toHaveCount(wordsOf(s.text).length); // one soft bar per word
    await page.clock.runFor(1000);
    await expect(echo).toHaveAttribute('data-on', 'true');
  });

  test('When you open Check after a run, then the whole sentence shows with the usual check and Hear it, for 7 seconds; when it closes, the echo returns (as in Flow 2.2)', async ({ page }) => {
    await fakeVoice(page);
    await openAloudReady(page);
    await startAloud(page);
    // During the run, Check isn't offered yet.
    await page.clock.runFor(1800);
    await expect(page.getByRole('button', { name: 'Check' })).toBeDisabled();
    await stepUntil(page, 'rest');
    const { s } = await cardSentence(page);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(view(page)).toHaveAttribute('data-checking', 'true');
    await expect(page.getByTestId('sentence')).toBeVisible();
    await expect(page.getByTestId('sentence')).toHaveText(s.text);
    await expect(page.getByTestId('card')).toHaveClass(/\bon\b/); // the usual check
    await page.getByRole('button', { name: '▶ Hear it' }).click();
    expect((await speechLog(page)).filter((e) => e.type === 'speak').map((e) => [e.text, e.rate])).toEqual([[s.text, 0.85]]);
    await page.clock.runFor(6900);
    await expect(view(page)).toHaveAttribute('data-checking', 'true');
    await page.clock.runFor(200);
    await expect(view(page)).toHaveAttribute('data-checking', 'false');
    await expect(page.getByRole('button', { name: '▶ Hear it' })).toHaveCount(0);
    await expect(page.getByTestId('echo')).toHaveAttribute('data-on', 'true');
    await expect(page.getByTestId('sentence')).toBeHidden();
  });

  test('When you open the check, then “hear it” and word meanings are there, and not on the main view', async ({ page }) => {
    // Meanings show for words not marked known, so here two words of the set are left unknown.
    await openApp(page);
    const set = SET_LIST.find((x) => x.id === 'es-0001') ?? SET_LIST[0];
    const leave = new Set(set.sentences[0].words.slice(-2).map((w) => w.lemma));
    await seedKnown(page, ALL_LEMMAS.filter((l) => !leave.has(l)));
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    await page.getByRole('searchbox').fill(set.sentences[0].text.slice(0, 12));
    await page.getByTestId('hit').first().click();
    await page.clock.runFor(3000); // the title plays first
    await holdTime(page);
    await page.getByRole('button', { name: 'Read this set aloud' }).click();
    await stepUntil(page, 'rest');
    // Main view: no meanings, no Hear it.
    await expect(page.locator('rt')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '▶ Hear it' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByRole('button', { name: '▶ Hear it' })).toBeVisible();
    // In the check: each word left unknown is yellow (to work out) or carries its meaning above it.
    const { s } = await cardSentence(page);
    const unknownShown = s.words.map((w, i) => ({ w, i })).filter((x) => leave.has(x.w.lemma));
    expect(unknownShown.length).toBeGreaterThan(0);
    for (const { w, i } of unknownShown) {
      const el = page.getByTestId('sentence').locator(`[data-i="${i}"]`);
      const yellow = await el.evaluate((e) => e.classList.contains('t'));
      const meaning = await el.evaluate((e) =>
        e.parentElement?.tagName === 'RUBY' && !e.parentElement.classList.contains('ph') ? e.parentElement.querySelector('rt')?.textContent : null,
      );
      const phrase = (s.phrases ?? []).find((p) => i >= p.start && i <= p.end);
      const phraseMeaning = await el.evaluate((e) => e.closest('ruby.ph')?.querySelector(':scope > rt')?.textContent ?? null);
      expect(yellow || meaning === w.meaning || (!!phrase && phraseMeaning === phrase.meaning), `${w.word}: yellow, its meaning, or its phrase's meaning`).toBe(true);
    }
  });

  test('When known words appear, then they stay highlighted, and the known/unknown toggle visibly can’t be changed here', async ({ page }) => {
    await openAloudReady(page);
    await startAloud(page);
    // During the run: known words in the phrase are highlighted.
    await stepUntil(page, 'run');
    await page.clock.runFor(300);
    await expect(page.getByTestId('phrase').locator('.k').first()).toBeVisible();
    await stepUntil(page, 'rest');
    await page.getByRole('button', { name: 'Check' }).click();
    const word = page.getByTestId('sentence').getByTestId('word').first();
    await expect(word).toHaveClass(/\bk\b/);
    await expect(word).toHaveClass(/\blocked\b/);
    await expect(word).toHaveAttribute('aria-disabled', 'true');
    expect(await word.evaluate((e) => getComputedStyle(e).cursor)).toBe('not-allowed');
    await word.click();
    await expect(word).toHaveClass(/\bk\b/); // still known: the tap changed nothing
  });

  test('When the threshold is changed in start-screen settings, then the say mark appears or disappears to match', async ({ page }) => {
    await openApp(page);
    const set = await page.getByTestId('preview').getAttribute('data-set');
    const lemmas = [...new Set(SET_LIST.find((x) => x.id === set)!.sentences.flatMap((x) => x.words.map((w) => w.lemma)))];
    const knownCount = Math.ceil(lemmas.length * 0.77);
    await seedKnown(page, lemmas.slice(0, knownCount)); // about 77% of this set's words
    const share = (knownCount / lemmas.length) * 100;
    for (const at of [60, 95, 75, 80, 100]) {
      await openSettings(page);
      await page.getByLabel('Offer it once').fill(String(at));
      await closeSheet(page);
      await page.getByRole('button', { name: 'Start' }).click();
      await expect(view(page)).toHaveAttribute('data-set', set!);
      if (share >= at) await expect(page.getByTestId('say-mark'), `${at}%`).toBeVisible();
      else await expect(page.getByTestId('say-mark'), `${at}%`).toHaveCount(0);
      await page.getByRole('button', { name: 'Back to the start screen' }).click();
      await page.getByRole('button', { name: 'Go', exact: true }).click();
    }
  });
});

test.describe('Card view: the say mark', () => {
  test('When a set’s known percent passes the threshold, then the say mark appears in the “Read it all” depth label, whatever the label reads', async ({ page }) => {
    await openApp(page);
    const set = await page.getByTestId('preview').getAttribute('data-set');
    const lemmas = [...new Set(SET_LIST.find((x) => x.id === set)!.sentences.flatMap((x) => x.words.map((w) => w.lemma)))];
    await seedKnown(page, lemmas.slice(0, Math.ceil(lemmas.length * 0.92))); // 92%: past the default 90%
    await startCard(page);
    await holdTime(page);
    const labels = new Set<string>();
    for (let k = 0; k < 8; k++) {
      const depth = page.getByTestId('depth');
      await expect(depth.getByTestId('say-mark')).toBeVisible();
      labels.add((await depth.textContent())!);
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await page.clock.runFor(400);
    }
    expect(labels.size).toBeGreaterThan(0);
  });

  test('When a set is below the threshold, then the say mark is absent', async ({ page }) => {
    await openApp(page);
    const set = await page.getByTestId('preview').getAttribute('data-set');
    const lemmas = [...new Set(SET_LIST.find((x) => x.id === set)!.sentences.flatMap((x) => x.words.map((w) => w.lemma)))];
    await seedKnown(page, lemmas.slice(0, Math.floor(lemmas.length * 0.85))); // 85%: under the default 90%
    await startCard(page);
    await holdTime(page);
    for (let k = 0; k < 6; k++) {
      await expect(page.getByTestId('depth')).toBeVisible();
      await expect(page.getByTestId('say-mark')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Read this set aloud' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await page.clock.runFor(400);
    }
  });
});
