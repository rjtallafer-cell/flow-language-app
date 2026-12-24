import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Shared helpers for the browser checks converted from Flow 2.2.

export interface Word {
  word: string;
  lemma: string;
  meaning: string;
}
export interface SetFile {
  id: string;
  title: string;
  description: string;
  language: string;
  sentences: { text: string; words: Word[]; phrases?: { start: number; end: number; text: string; meaning: string }[] }[];
}
export const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
export const SET_LIST: SetFile[] = released
  .sort()
  .map((id) => JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8')));
export const SETS: Record<string, SetFile> = Object.fromEntries(SET_LIST.map((s) => [s.id, s]));
export const ALL_LEMMAS = [...new Set(SET_LIST.flatMap((s) => s.sentences.flatMap((x) => x.words.map((w) => w.lemma))))];

/** How often each dictionary form appears across the library (worked out here, separately from the app). */
export const FREQ = new Map<string, number>();
for (const s of SET_LIST) for (const x of s.sentences) for (const w of x.words) FREQ.set(w.lemma, (FREQ.get(w.lemma) ?? 0) + 1);

/** The words to work out, as the plan describes them: 1, 2, 3 or 3 not-known words, most common first. */
export function expectedReady(words: Word[], known: Set<string>) {
  const share = words.filter((w) => known.has(w.lemma)).length / words.length;
  const lv = share >= 0.95 ? 4 : share >= 0.85 ? 3 : share >= 0.65 ? 2 : 1;
  const unknown = [...new Set(words.map((w) => w.lemma).filter((l) => !known.has(l)))].sort(
    (a, b) => (FREQ.get(b) ?? 0) - (FREQ.get(a) ?? 0) || a.length - b.length,
  );
  return { lv, ready: new Set(unknown.slice(0, [0, 1, 2, 3, 3][lv])), unknown };
}

/** Open a set at one of its sentences through search (real time; install the clock afterwards if needed). */
export async function openSentence(page: Page, setId: string, n: number) {
  const text = SETS[setId].sentences[n].text;
  await page.getByRole('button', { name: 'Find by what you remember' }).click();
  await page.getByRole('searchbox').fill(text.replace(/[¿¡.,!?]/g, '').split(' ').slice(0, 4).join(' '));
  await page.locator(`[data-testid=hit][data-set="${setId}"][data-sentence="${n}"]`).first().click();
}

export const DEPTH = ['', 'Catch one word', 'Gist + targets', 'Close read', 'Read it all'];

/**
 * A stand-in for the phone's Spanish voice: it records what is said and "speaks" for a time scaled to the
 * number of words (about 0.33 s a word at normal rate), on the page's clock.
 */
export async function fakeVoice(page: Page) {
  await page.addInitScript(() => {
    type U = { text: string; rate: number; lang: string; voice: unknown; _t?: number; onstart?: () => void; onend?: () => void; onboundary?: unknown; onerror?: unknown };
    const log: { type: string; text: string; rate?: number; at: number }[] = [];
    (window as unknown as { __speech: typeof log }).__speech = log;
    let current: U | null = null;
    class Utterance {
      text: string;
      rate = 1;
      lang = '';
      voice: unknown = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    const synth = {
      getVoices: () => [{ lang: 'es-ES', name: 'Test voice' }],
      speak(u: U) {
        if (current) log.push({ type: 'overlap', text: current.text, at: Date.now() });
        log.push({ type: 'speak', text: u.text, rate: u.rate, at: Date.now() });
        current = u;
        u.onstart?.();
        const n = (u.text.match(/\p{L}+/gu) ?? []).length;
        u._t = window.setTimeout(() => {
          log.push({ type: 'end', text: u.text, at: Date.now() });
          current = null;
          u.onend?.();
        }, (n * 330) / (u.rate || 1));
      },
      cancel() {
        if (!current) return;
        clearTimeout(current._t);
        log.push({ type: 'cancel', text: current.text, at: Date.now() });
        current = null;
      },
    };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  });
}

export const speechLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __speech: { type: string; text: string; rate?: number; at: number }[] }).__speech);

/** Let simulated time pass, one frame per second at most. */
export async function pass(page: Page, ms: number) {
  for (let t = 0; t < ms; t += 1000) await page.clock.fastForward(Math.min(1000, ms - t));
}

/** Open the app with a simulated clock. */
export async function openApp(page: Page) {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
}

/** Tap Start and let the title play, so a sentence shows. */
export async function startCard(page: Page) {
  await page.getByRole('button', { name: 'Start' }).click();
  await pass(page, 3000);
  await expect(page.getByTestId('sentence')).toBeVisible();
}

/** Hold the clock still, so nothing moves on by itself while a check runs. */
export async function holdTime(page: Page) {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 50);
}

export const cardSet = async (page: Page) => SETS[(await page.getByTestId('card-view').getAttribute('data-set'))!];
export const cardSentence = async (page: Page) => {
  const set = await cardSet(page);
  return { set, n: Number(await page.getByTestId('card-view').getAttribute('data-sentence')), s: set.sentences[Number(await page.getByTestId('card-view').getAttribute('data-sentence'))] };
};

/** Save known words straight into the app's storage, then reload so the app reads them. */
export async function seedKnown(page: Page, lemmas: string[]) {
  await page.evaluate(async (ls) => {
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.open('flow');
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('known', 'readwrite');
        for (const l of ls) tx.objectStore('known').put({ id: `es:${l}`, language: 'es', lemma: l, at: 0 });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      r.onerror = () => reject(r.error);
    });
  }, lemmas);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
}

/** Read a whole table from the app's storage. */
export async function readTable<T>(page: Page, table: string): Promise<T[]> {
  return page.evaluate(
    (t) =>
      new Promise<T[]>((resolve, reject) => {
        const r = indexedDB.open('flow');
        r.onsuccess = () => {
          const db = r.result;
          const q = db.transaction(t).objectStore(t).getAll();
          q.onsuccess = () => {
            db.close();
            resolve(q.result as T[]);
          };
          q.onerror = () => reject(q.error);
        };
      }),
    table,
  );
}

/** Change a setting through the settings sheet. */
export async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings and stats' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings and stats' })).toBeVisible();
}
export async function closeSheet(page: Page) {
  await page.getByRole('button', { name: 'Close' }).click();
}

/** The known words as the app shows them (green), as dictionary forms, for the sentence on the card. */
export async function knownOnCard(page: Page) {
  const { s } = await cardSentence(page);
  const k = new Set<string>();
  for (const el of await page.getByTestId('sentence').getByTestId('word').all())
    if (/\bk\b/.test((await el.getAttribute('class')) ?? '')) k.add(s.words[Number(await el.getAttribute('data-i'))].lemma);
  return k;
}
