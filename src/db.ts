// Everything saved on the device lives in IndexedDB through Dexie.
// Stored data versions:
//   1 (Dec 21): settings only. New settings are new rows, so a missing row simply means the default.
//   2 (Dec 24): adds known words. Settings are untouched by the upgrade.
import Dexie, { type Table } from 'dexie';
import { DEFAULT_PACE, clampPace } from './engine/timing';

/** How you change sentences on a phone: Buttons (back, Pause, next above the card, plus the top swipe) or Swipe only. */
export type PhoneControls = 'buttons' | 'swipe';

export interface Settings {
  pace: number;
  inOrder: boolean;
  phoneControls: PhoneControls;
}

export const DEFAULT_SETTINGS: Settings = { pace: DEFAULT_PACE, inOrder: false, phoneControls: 'buttons' };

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

class FlowDB extends Dexie {
  settings!: Table<SettingRow, string>;
  known!: Table<KnownRow, string>;
  constructor() {
    super('flow');
    this.version(1).stores({ settings: 'key' });
    this.version(2).stores({ settings: 'key', known: 'id, language' });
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
