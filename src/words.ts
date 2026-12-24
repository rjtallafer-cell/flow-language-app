// Word logic shared by the card, feed, start screen, read-aloud and stats, converted from Flow 2.2.
// Flow 2.2 tracks words by their spelling; this app tracks them by dictionary form (plan: known words).
import commonText from '../pipeline/data/common-lemmas-es.txt?raw';
import type { FlowSet, Sentence } from './content';
import { knownId } from './db';

/** The depth labels, by level 1–4, and how many words each level leaves to work out (as in Flow 2.2). */
export const DEPTH_NAMES = ['', 'Catch one word', 'Gist + targets', 'Close read', 'Read it all'] as const;
export const READY_CAP = [0, 1, 2, 3, 3] as const;

/** Level 1–4 from the share of a sentence's words you know: under 65%, 65%, 85%, 95% (as in Flow 2.2). */
export function level(share: number): 1 | 2 | 3 | 4 {
  return share >= 0.95 ? 4 : share >= 0.85 ? 3 : share >= 0.65 ? 2 : 1;
}

/** The most common dictionary forms, most common first (from the content pipeline's frequency list). */
export const COMMON_LEMMAS: string[] = commonText
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

/** "Add common words" adds this many of the most common dictionary forms. */
export const STARTER_COUNT = 150;
export const STARTER = COMMON_LEMMAS.slice(0, STARTER_COUNT);
/** Very common little words (articles, prepositions...) don't count when comparing what two sets are about. */
const GLUE = new Set(COMMON_LEMMAS.slice(0, 60));

export const idOf = (set: FlowSet, lemma: string) => knownId(set.language, lemma);

export class Library {
  /** How often each dictionary form appears across all the sets. */
  readonly freq = new Map<string, number>();
  private readonly lemmas: Set<string>[];
  private readonly content: Set<string>[];

  constructor(readonly sets: FlowSet[]) {
    for (const s of sets)
      for (const x of s.sentences) for (const w of x.words) this.freq.set(idOf(s, w.lemma), (this.freq.get(idOf(s, w.lemma)) ?? 0) + 1);
    this.lemmas = sets.map((s) => new Set(s.sentences.flatMap((x) => x.words.map((w) => idOf(s, w.lemma)))));
    this.content = sets.map((s, k) => new Set([...this.lemmas[k]].filter((id) => !GLUE.has(id.slice(id.indexOf(':') + 1)))));
  }

  /** Every dictionary form in a set, once each. */
  lemmasOf(k: number) {
    return this.lemmas[k];
  }

  /** The share of a set's dictionary forms you know. */
  cover(k: number, known: Set<string>) {
    const ls = [...this.lemmas[k]];
    return ls.length ? ls.filter((id) => known.has(id)).length / ls.length : 1;
  }

  /** How many of a set's dictionary forms you haven't marked known. */
  left(k: number, known: Set<string>) {
    return [...this.lemmas[k]].filter((id) => !known.has(id)).length;
  }

  /** How much two sets are about the same things: shared content words over all their content words. */
  prox(a: number, b: number) {
    const A = this.content[a];
    const B = this.content[b];
    let n = 0;
    A.forEach((w) => B.has(w) && n++);
    return n / (A.size + B.size - n || 1);
  }

  /** Good footing: the closer a set is to 80% known, the better (Flow 2.2 start). */
  fit(k: number, known: Set<string>) {
    return Math.max(0, 1 - Math.abs(this.cover(k, known) - 0.8) * 2);
  }

  /** What a sentence's words look like to you now. */
  analyse(set: FlowSet, s: Sentence, known: Set<string>) {
    const ids = s.words.map((w) => idOf(set, w.lemma));
    const kn = ids.filter((id) => known.has(id)).length;
    const lv = level(ids.length ? kn / ids.length : 1);
    const unknown = this.byCommon([...new Set(ids.filter((id) => !known.has(id)))]);
    return { ids, lv, ready: new Set(unknown.slice(0, READY_CAP[lv])), unknown };
  }

  /** Most common in the library first, then shortest. */
  byCommon(ids: string[]) {
    return [...ids].sort((a, b) => (this.freq.get(b) ?? 0) - (this.freq.get(a) ?? 0) || a.length - b.length);
  }
}

export type Pick = 'near' | 'rand';

/**
 * Which set comes next (Flow 2.2's "How sets are picked"). Never the set you came from or the two sets
 * before it, when there are enough sets. Nearby favors sets sharing words with the one before and sets
 * near 80% known; `close` (0–1) is how strongly it stays near, loosening as you drift.
 */
export function pickSet(
  lib: Library,
  known: Set<string>,
  pick: Pick,
  from: number | null,
  recent: number[],
  close: number,
  random: () => number = Math.random,
): number {
  const all = lib.sets.map((_, k) => k);
  const last2 = recent.slice(-2);
  let c = all.filter((k) => k !== from && !last2.includes(k));
  if (!c.length) c = all.filter((k) => k !== from);
  if (!c.length) c = all;
  if (pick === 'rand') return c[Math.floor(random() * c.length)];
  return c
    .map((k) => ({ k, v: (from == null ? 0 : lib.prox(from, k) * 3 * close) + lib.fit(k, known) * 0.5 + random() * (1.2 - close) }))
    .sort((a, b) => b.v - a.v)[0].k;
}

/** The sentence split into plain text and its words, each word with its place in the word list. */
export type Part = string | { text: string; i: number };
export function splitWords(s: Sentence): Part[] {
  const out: Part[] = [];
  let pos = 0;
  s.words.forEach((w, i) => {
    const at = s.text.indexOf(w.word, pos);
    if (at < 0) return;
    if (at > pos) out.push(s.text.slice(pos, at));
    out.push({ text: w.word, i });
    pos = at + w.word.length;
  });
  if (pos < s.text.length) out.push(s.text.slice(pos));
  return out;
}

/** Listening shapes: the same word always gets the same shape (as in Flow 2.2). */
const SHAPES = '● ▲ ■ ◆ ★ ✦ ✚ ◐'.split(' ');
export function shapeOf(word: string) {
  const w = word.toLocaleLowerCase('es');
  const h = [...w].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);
  return SHAPES[h % SHAPES.length];
}

/** Small linking words that lean on the word after them (Flow 2.2's list, by spelling). */
export const LINKING = new Set(
  'el la los las un una unos unas lo al del a de en por para con sin sobre desde hasta entre hacia y o e ni que pero porque si como cuando me te se nos le les mi mis tu tus su sus nuestro no muy más este esta estos estas ese esa otro otra mucho cada todo toda todos dos'.split(' '),
);
/** Joining words. They start a new thought, so in the hold-a-word grouping they don't lean on the next word (Robert, Dec 24, 2026). */
export const JOINING = new Set('y e o ni que pero porque si como cuando'.split(' '));
const BREAK = /[,;:()—–"«»]/;

/** A run of words, first to last, counted from 0. */
export interface Span {
  a: number;
  b: number;
}

/**
 * How a sentence's words group (as in Flow 2.2). `phraseAt[i]` is the phrase meaning word i belongs to.
 * `chunks` are the likely groupings: each phrase or word, with any lone linking words before it leaning on it,
 * unless punctuation comes between. Reading aloud is built from them.
 * `ties` are what a held word is likely tied to: the chunks trimmed, so a phrase with its own meaning is exactly its
 * own words, and a joining word (“y”, “pero”) stands alone.
 */
export function groupings(s: Sentence) {
  const n = s.words.length;
  const phraseAt: (import('./content').PhraseMeaning | null)[] = new Array(n).fill(null);
  for (const p of s.phrases ?? []) for (let i = p.start; i <= p.end && i < n; i++) phraseAt[i] = p;
  const parts = splitWords(s);
  const tail: string[] = new Array(n).fill('');
  parts.forEach((p, k) => {
    if (typeof p !== 'string') {
      const next = parts[k + 1];
      tail[p.i] = typeof next === 'string' ? next : '';
    }
  });
  const units: Span[] = [];
  for (let k = 0; k < n; ) {
    const p = phraseAt[k];
    const u = p && p.start === k ? { a: p.start, b: Math.min(p.end, n - 1) } : { a: k, b: k };
    units.push(u);
    k = u.b + 1;
  }
  const chunks: Span[] = [];
  let start: number | null = null;
  units.forEach((u, m) => {
    if (start === null) start = u.a;
    const lone = u.a === u.b && !phraseAt[u.a] && LINKING.has(s.words[u.a].word.toLocaleLowerCase('es'));
    if (lone && m < units.length - 1 && !BREAK.test(tail[u.b])) return;
    chunks.push({ a: start, b: u.b });
    start = null;
  });
  if (start !== null) chunks.push({ a: start, b: n - 1 });
  const ties: Span[] = [];
  for (const c of chunks)
    for (let i = c.a; i <= c.b; ) {
      const p = phraseAt[i];
      let b = i;
      if (p) b = Math.min(p.end, c.b);
      else if (!JOINING.has(s.words[i].word.toLocaleLowerCase('es')))
        while (b < c.b && !phraseAt[b + 1] && !JOINING.has(s.words[b + 1].word.toLocaleLowerCase('es'))) b++;
      ties.push({ a: i, b });
      i = b + 1;
    }
  return { phraseAt, chunks, ties, tail };
}

/** A read-aloud phrase: a run of words, and how long it stays. */
export interface Phrase {
  words: { text: string; i: number; tail: string }[];
  ms: number;
}

/**
 * Breath groups for reading aloud, made from the sentence's own groupings: up to about four words, always
 * broken at punctuation, never splitting a phrase or a linking word from the word after it (as in Flow 2.2).
 * Each word gets 0.34 s + 0.03 s per letter, with a small random spread (0.92–1.08), divided by pace.
 */
export function phrases(s: Sentence, pace: number, random: () => number = Math.random): Phrase[] {
  const { chunks, tail } = groupings(s);
  const groups: Span[] = [];
  let g: Span | null = null;
  for (const c of chunks) {
    if (g && c.b - g.a + 1 > 4) {
      groups.push(g);
      g = null;
    }
    g = g ? { a: g.a, b: c.b } : { a: c.a, b: c.b };
    if (/[,;:.!?…]/.test(tail[c.b])) {
      groups.push(g);
      g = null;
    }
  }
  if (g) groups.push(g);
  return groups.map(({ a, b }) => {
    const words = [];
    for (let i = a; i <= b; i++) words.push({ text: s.words[i].word, i, tail: tail[i] });
    return { words, ms: words.reduce((t, w) => t + ((340 + 30 * w.text.length) * (0.92 + random() * 0.16)) / pace, 0) };
  });
}

/** Lowercase without accents, for search. */
export const deaccent = (s: string) =>
  s
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
