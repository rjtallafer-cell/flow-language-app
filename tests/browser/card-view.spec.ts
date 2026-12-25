import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Each test's name is its check sentence from docs/check-and-proof-plan.md.
// The page's clock is simulated, so minutes of playing pass in an instant.

interface SetFile {
  id: string;
  title: string;
  description: string;
  sentences: { text: string }[];
}
const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
const SETS: Record<string, SetFile> = Object.fromEntries(
  released.map((id) => [id, JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8'))]),
);

async function openCard(page: Page) {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByTestId('card-view')).toBeVisible();
}

const currentSet = async (page: Page) => SETS[(await page.getByTestId('card-view').getAttribute('data-set'))!];

/** Let simulated time pass, one frame per second (the app moves on at most a second per frame). */
async function pass(page: Page, ms: number) {
  for (let t = 0; t < ms; t += 1000) await page.clock.fastForward(Math.min(1000, ms - t));
}

async function waitForSentence(page: Page) {
  await pass(page, 3000); // the title plays first
  await expect(page.getByTestId('sentence')).toBeVisible();
}

test.describe('Set engine', () => {
  test('When you interact with a set, then it stays on that set and cycles it indefinitely until you move on', async ({ page }) => {
    await openCard(page);
    await waitForSentence(page);
    const set = await currentSet(page);
    await page.getByTestId('sentence').click();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-engaged', 'true');
    const seen = new Set<string>();
    // Five minutes of playing, with a tap on the sentence once a minute.
    for (let m = 0; m < 5; m++) {
      for (let s = 0; s < 12; s++) {
        await pass(page, 5000);
        seen.add((await page.getByTestId('sentence').textContent())!);
        await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
      }
      await page.getByTestId('sentence').click();
    }
    // It went round the whole set, more than once, and never left it.
    expect([...seen].sort()).toEqual(set.sentences.map((s) => s.text).sort());
  });

  test('When 90 seconds pass with no touch, then the idle pause screen appears, and only a tap resumes', async ({ page }) => {
    await openCard(page);
    await pass(page, 89_000);
    await expect(page.getByTestId('idle')).toHaveCount(0);
    await pass(page, 2_000);
    await expect(page.getByTestId('idle')).toBeVisible();
    await expect(page.getByTestId('idle')).toContainText('Paused');
    // Waiting doesn't resume it, and nothing changes underneath.
    const before = await page.getByTestId('card-view').getAttribute('data-set');
    const text = await page.getByTestId('sentence').textContent().catch(() => null);
    await pass(page, 3 * 60_000);
    await expect(page.getByTestId('idle')).toBeVisible();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', before!);
    if (text !== null) await expect(page.getByTestId('sentence')).toHaveText(text);
    // A tap does.
    await page.getByTestId('idle').click();
    await expect(page.getByTestId('idle')).toHaveCount(0);
    await expect(page.getByTestId('card-view')).not.toHaveAttribute('data-phase', 'idle');
  });
});

test.describe('Card view', () => {
  test('When you press next or back, then the sentence changes within the same set, never to another set, and back returns to the sentence you just saw', async ({ page }) => {
    await openCard(page);
    await waitForSentence(page);
    const set = await currentSet(page);
    const texts = set.sentences.map((s) => s.text);
    const sentence = page.getByTestId('sentence');
    const shown: string[] = [(await sentence.textContent())!];
    for (let k = 0; k < 25; k++) {
      await page.getByRole('button', { name: 'Another sentence' }).click();
      await expect(sentence).not.toHaveText(shown.at(-1)!);
      const t = (await sentence.textContent())!;
      expect(texts).toContain(t);
      shown.push(t);
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
    }
    // Back walks back through exactly what was shown, still in the same set.
    for (let k = 0; k < 5; k++) {
      await page.getByRole('button', { name: 'Previous sentence' }).click();
      shown.pop();
      await expect(sentence).toHaveText(shown.at(-1)!);
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set.id);
    }
  });

  test('When you look at the card, then nothing shows position (no dots) and the upcoming sentence’s text is never visible', async ({ page }) => {
    await openCard(page);
    // Look at many moments: during the title, mid-sentence, while a sentence dims away, across set changes.
    for (let k = 0; k < 80; k++) {
      // One snapshot of the card: its set, everything on it, and the sentence it shows, read at the same instant.
      const { setId, all, shown } = await page.getByTestId('card-view').evaluate((el) => ({
        setId: el.getAttribute('data-set')!,
        all: (el as HTMLElement).innerText + '\n' + el.textContent,
        shown: el.querySelector('[data-testid=sentence]')?.textContent ?? null,
      }));
      const set = SETS[setId];
      const present = set.sentences.filter((s) => all.includes(s.text));
      expect(present.length).toBeLessThanOrEqual(1);
      if (shown !== null) expect(present.map((s) => s.text)).toEqual([shown]);
      // No position markers of any kind.
      await expect(page.locator('[role=progressbar], [role=tablist], .dot, .dots, progress')).toHaveCount(0);
      expect(all).not.toMatch(/\b\d+\s*(\/|of|de)\s*\d+\b/);
      await pass(page, 700);
      if (k % 20 === 19 && (await page.getByTestId('idle').count())) await page.getByTestId('idle').click();
    }
  });

  test('When you tap the set title, then a panel shows facts and a target-language description, with no stats', async ({ page }) => {
    await openCard(page);
    await waitForSentence(page);
    const set = await currentSet(page);
    await page.getByTestId('set-title').click();
    const panel = page.getByRole('dialog', { name: 'About this set' });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('heading')).toHaveText(set.title);
    await expect(panel.getByTestId('set-description')).toHaveText(set.description);
    await expect(panel.getByTestId('set-description')).toHaveAttribute('lang', 'es');
    await expect(panel.getByTestId('set-facts')).toHaveText(`Español · ${set.sentences.length} frases`);
    // No stats: no percentages, counts of known words, times or visits.
    const text = (await panel.innerText()).toLowerCase();
    expect(text).not.toMatch(/%|known|conoc|visit|time|tiempo|min\b|stat/);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(panel).toHaveCount(0);
  });
});

test.describe('Settings', () => {
  test('When you have never moved the pace slider, then pace is 0.9×', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Pace')).toHaveValue('0.9');
    await expect(page.getByTestId('pace-value')).toHaveText('0.9×');
    await expect(page.getByLabel('Pace')).toHaveAttribute('min', '0.6');
    await expect(page.getByLabel('Pace')).toHaveAttribute('max', '1.6');
  });

  test('When you change any setting, then it is still set after closing and reopening the app', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('Pace').fill('1.3');
    await page.getByLabel('Sentences in order').check();
    await expect(page.getByTestId('pace-value')).toHaveText('1.3×');
    // The settings converted from Flow 2.2 too (sound is switched on the card; checked in its own test).
    await page.getByRole('radio', { name: 'Random' }).click();
    await page.getByLabel('Offer it once').fill('75');
    await page.getByLabel('Head start').check();
    await page.waitForTimeout(300); // let the save finish
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Pace')).toHaveValue('1.3');
    await expect(page.getByTestId('pace-value')).toHaveText('1.3×');
    await expect(page.getByLabel('Sentences in order')).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByLabel('Offer it once')).toHaveValue('75');
    await expect(page.getByTestId('aloud-at-value')).toHaveText('75%');
    await expect(page.getByLabel('Head start')).toBeChecked();
    // And the saved setting is what the card view plays with: in order means the first sentence first.
    await page.getByRole('button', { name: 'Close' }).click();
    await page.clock.install();
    await page.getByRole('button', { name: 'Start' }).click();
    await pass(page, 3000);
    const set = await currentSet(page);
    await expect(page.getByTestId('sentence')).toHaveText(set.sentences[0].text);
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await expect(page.getByTestId('sentence')).toHaveText(set.sentences[1].text);
  });
});
