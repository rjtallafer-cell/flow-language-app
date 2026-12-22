// Timing chosen by Robert on Dec 21, 2026 (plan: "Decisions to compare", taken from Flow 2.2).
export const BASE_MS = 1800;
export const PER_WORD_MS = 420;
export const SOUND_EXTRA_MS = 1200;
export const SPREAD_MIN = 0.7;
export const SPREAD_MAX = 1.45;
export const DEFAULT_PACE = 0.9;
export const PACE_MIN = 0.6;
export const PACE_MAX = 1.6;
export const PACE_STEP = 0.1;
export const IDLE_MS = 90_000;
export const ALOUD_IDLE_MS = 300_000;

// Look-and-feel timings (not plan decisions): how long the set title plays before shrinking,
// how long before a sentence ends it starts to dim, and how long a tapped title stays visible.
export const TITLE_MS = 2500;
export const LEAVE_MS = 1400;
export const TITLE_PEEK_MS = 3000;
// After Play, a sentence stays at least this long before moving on (as in the changing-sentences sample).
export const RESUME_MIN_MS = LEAVE_MS + 1600;

export interface StayOptions {
  pace: number;
  sound?: boolean;
}

export function wordCount(text: string): number {
  return (text.match(/\p{L}+/gu) ?? []).length;
}

export function clampPace(pace: number): number {
  if (!Number.isFinite(pace)) return DEFAULT_PACE;
  return Math.round(Math.min(PACE_MAX, Math.max(PACE_MIN, pace)) * 10) / 10;
}

function baseMs(text: string, sound: boolean): number {
  return BASE_MS + PER_WORD_MS * wordCount(text) + (sound ? SOUND_EXTRA_MS : 0);
}

/** The shortest and longest a sentence may stay, in milliseconds. */
export function stayRange(text: string, { pace, sound = false }: StayOptions): [number, number] {
  const b = baseMs(text, sound) / pace;
  return [b * SPREAD_MIN, b * SPREAD_MAX];
}

/** How long a sentence stays this time: its range, picked at random. */
export function stayMs(text: string, { pace, sound = false }: StayOptions, random: () => number = Math.random): number {
  const spread = SPREAD_MIN + random() * (SPREAD_MAX - SPREAD_MIN);
  return (baseMs(text, sound) * spread) / pace;
}
