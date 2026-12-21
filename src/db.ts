// Everything saved on the device lives in IndexedDB through Dexie.
// Version 1 of the stored data: settings only.
import Dexie, { type Table } from 'dexie';
import { DEFAULT_PACE, clampPace } from './engine/timing';

export interface Settings {
  pace: number;
  inOrder: boolean;
}

export const DEFAULT_SETTINGS: Settings = { pace: DEFAULT_PACE, inOrder: false };

interface SettingRow {
  key: string;
  value: unknown;
}

class FlowDB extends Dexie {
  settings!: Table<SettingRow, string>;
  constructor() {
    super('flow');
    this.version(1).stores({ settings: 'key' });
  }
}

export const db = new FlowDB();

export async function loadSettings(): Promise<Settings> {
  const rows = await db.settings.toArray();
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    pace: typeof saved.pace === 'number' ? clampPace(saved.pace) : DEFAULT_SETTINGS.pace,
    inOrder: typeof saved.inOrder === 'boolean' ? saved.inOrder : DEFAULT_SETTINGS.inOrder,
  };
}

export async function saveSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  await db.settings.put({ key, value });
}
