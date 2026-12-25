// Everything saved on the device lives in IndexedDB through Dexie.
// Stored data versions:
//   1 (Dec 21): settings only. New settings are new rows, so a missing row simply means the default.
//   2 (Dec 24): adds known words. Settings are untouched by the upgrade.
//   3 (Dec 24): adds history (words met, set visits) and Flow 2.2's settings. Earlier data is untouched.
import Dexie, { type Table } from 'dexie';
import { DEFAULT_PACE, clampPace } from './engine/timing';

/** How you change sentences on a phone: Buttons (back, Pause, next above the card, plus the top swipe) or Swipe only. */
export type PhoneControls = 'buttons' | 'swipe';

export interface Settings {
  pace: number;
  inOrder: boolean;
  phoneControls: PhoneControls;
  /** Listening: the card's speaker switches the whole app (Flow 2.2's mode). */
  sound: boolean;
  /** How sets are picked: Nearby or Random. */
  pick: 'near' | 'rand';
  /** Reading aloud is offered once this percent of a set's words are known. */
  aloudAt: number;
  aloudHeadStart: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  pace: DEFAULT_PACE,
  inOrder: false,
  phoneControls: 'buttons',
  sound: false,
  pick: 'near',
  aloudAt: 90,
  aloudHeadStart: false,
};

interface SettingRow {
  key: string;
  value: unknown;
}

/** A word you know, tracked by its dictionary form, per language (so other languages can be added later). */
interface KnownRow {
  id: string; // `${language}:${lemma}`
  language: string;
  lemma: string;
  at: number; // when it was marked known
}

/** How many times you've met a word (each time a sentence holding it shows), by dictionary form. */
interface MetRow {
  id: string; // `${language}:${lemma}`
  count: number;
}

/** A set you've opened: when last, and the sentence you were last on. */
interface VisitRow {
  setId: string;
  at: number;
  sentence: number;
}

class FlowDB extends Dexie {
  settings!: Table<SettingRow, string>;
  known!: Table<KnownRow, string>;
  met!: Table<MetRow, string>;
  visits!: Table<VisitRow, string>;
  constructor() {
    super('flow');
    this.version(1).stores({ settings: 'key' });
    this.version(2).stores({ settings: 'key', known: 'id, language' });
    this.version(3).stores({ settings: 'key', known: 'id, language', met: 'id', visits: 'setId, at' });
    // "In order" became one switch for the whole app (Robert, Dec 23): read aloud's own switch, saved by the Dec 24
    // version, folds into it once, so either one being on keeps it on.
    this.version(4)
      .stores({ settings: 'key', known: 'id, language', met: 'id', visits: 'setId, at' })
      .upgrade(async (tx) => {
        const table = tx.table<SettingRow, string>('settings');
        const old = await table.get('aloudInOrder');
        if (!old) return;
        if (old.value === true) await table.put({ key: 'inOrder', value: true });
        await table.delete('aloudInOrder');
      });
  }
}

export const db = new FlowDB();

export async function loadSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    pace: typeof saved.pace === 'number' ? clampPace(saved.pace) : DEFAULT_SETTINGS.pace,
    inOrder: typeof saved.inOrder === 'boolean' ? saved.inOrder : DEFAULT_SETTINGS.inOrder,
    phoneControls:
      saved.phoneControls === 'buttons' || saved.phoneControls === 'swipe'
        ? saved.phoneControls
        : DEFAULT_SETTINGS.phoneControls,
    sound: typeof saved.sound === 'boolean' ? saved.sound : DEFAULT_SETTINGS.sound,
    pick: saved.pick === 'near' || saved.pick === 'rand' ? saved.pick : DEFAULT_SETTINGS.pick,
    aloudAt:
      typeof saved.aloudAt === 'number' && saved.aloudAt >= 60 && saved.aloudAt <= 100
        ? Math.round(saved.aloudAt / 5) * 5
        : DEFAULT_SETTINGS.aloudAt,
    aloudHeadStart: typeof saved.aloudHeadStart === 'boolean' ? saved.aloudHeadStart : DEFAULT_SETTINGS.aloudHeadStart,
  };
}

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.settings.put({ key, value });
}

export const knownId = (language: string, lemma: string) => `${language}:${lemma}`;

/** Every known word, as ids like "es:casa". */
export async function loadKnown(): Promise<Set<string>> {
  return new Set(await db.known.toCollection().primaryKeys());
}

export async function setKnown(language: string, lemma: string, known: boolean) {
  const id = knownId(language, lemma);
  if (known) await db.known.put({ id, language, lemma, at: Date.now() });
  else await db.known.delete(id);
}

/** Mark many words known at once (Add common words). */
export async function addKnown(language: string, lemmas: string[]) {
  const at = Date.now();
  await db.known.bulkPut(lemmas.map((lemma) => ({ id: knownId(language, lemma), language, lemma, at })));
}

/** Clear all known words. */
export async function clearKnown() {
  await db.known.clear();
}

export async function loadMet(): Promise<Map<string, number>> {
  return new Map((await db.met.toArray()).map((r) => [r.id, r.count]));
}

/** Count each word of a sentence as met once more. */
export async function addMet(ids: string[]) {
  await db.transaction('rw', db.met, async () => {
    for (const id of ids) {
      const row = await db.met.get(id);
      await db.met.put({ id, count: (row?.count ?? 0) + 1 });
    }
  });
}

export interface Visit {
  setId: string;
  at: number;
  sentence: number;
}

/** Sets you've opened, most recent first. */
export async function loadVisits(): Promise<Visit[]> {
  return (await db.visits.orderBy('at').reverse().toArray()).map(({ setId, at, sentence }) => ({ setId, at, sentence }));
}

export async function putVisit(v: Visit) {
  await db.visits.put(v);
}
