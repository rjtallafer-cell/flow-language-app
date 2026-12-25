import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import type { FlowSet } from '../../src/content';
import { AloudRun, COUNT_MS } from '../../src/engine/aloud';
import { Player } from '../../src/engine/player';
import { ALOUD_IDLE_MS, CHECK_MS, DEFAULT_PACE, stayRange } from '../../src/engine/timing';
import { JOINING, LINKING, Library, READY_CAP, groupings, level, phrases, pickSet, splitWords } from '../../src/words';

// Each test's name is its check sentence from docs/check-and-proof-plan.md (the parts converted from Flow 2.2).
// Logic runs on simulated time and seeded random numbers, so it can be checked thousands of times.

const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
const SETS: FlowSet[] = released.map((id) => JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8')));
const settings = { pace: DEFAULT_PACE, inOrder: false };

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A made-up library: sets that share words (or don't), so feed picks can be checked on a known shape. */
function fakeSet(id: string, lemmas: string[]): FlowSet {
  return {
    id,
    language: 'es',
    title: id,
    description: '',
    sentences: [{ text: lemmas.join(' ') + '.', words: lemmas.map((l) => ({ word: l, lemma: l, meaning: l })) }],
  };
}

const ids = (set: FlowSet, lemmas: string[]) => new Set(lemmas.map((l) => `${set.language}:${l}`));

describe('Card view, known words, Check and history', () => {
  test('When Check closes, after 7 seconds or by tapping Check again, then the sentence gets a full fresh stay before moving on (as in Flow 2.2)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = seeded(seed);
      for (const how of ['time', 'tap'] as const) {
        const p = new Player(SETS, settings, seed % SETS.length, r);
        p.advance(p.snapshot().remainingMs + 1); // the title ends
        p.advance(p.snapshot().remainingMs * r()); // somewhere in the sentence
        const shown = p.sentence;
        p.openCheck(CHECK_MS);
        expect(p.checking).toBe(true);
        if (how === 'time') {
          p.advance(CHECK_MS - 1);
          expect(p.checking, 'still open just before 7 s').toBe(true);
          expect(p.sentence).toBe(shown);
          p.advance(1);
        } else {
          p.advance(CHECK_MS * r() * 0.9);
          p.closeCheck();
        }
        expect(p.checking).toBe(false);
        expect(p.sentence, 'the sentence did not move on while Check was open').toBe(shown);
        const [min] = stayRange(SETS[p.setIndex].sentences[shown].text, settings);
        expect(p.snapshot().remainingMs).toBeGreaterThanOrEqual(min - 1e-6);
      }
    }
  });

  test('Words to work out: Check picks 1, 2, 3 or 3 not-known words for the four depths, the most common in the library first', () => {
    // (Supports "When you tap Check, then for 7 seconds the sentence shows its words to work out in yellow...".)
    expect([0.1, 0.64, 0.65, 0.84, 0.85, 0.94, 0.95, 1].map(level)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    const lib = new Library(SETS);
    const r = seeded(7);
    for (let run = 0; run < 300; run++) {
      const set = SETS[run % SETS.length];
      const s = set.sentences[Math.floor(r() * set.sentences.length)];
      const known = new Set(s.words.filter(() => r() < r()).map((w) => `es:${w.lemma}`));
      const a = lib.analyse(set, s, known);
      const share = s.words.filter((w) => known.has(`es:${w.lemma}`)).length / s.words.length;
      expect(a.lv).toBe(level(share));
      const unknown = [...new Set(s.words.map((w) => `es:${w.lemma}`).filter((id) => !known.has(id)))];
      expect(a.ready.size).toBe(Math.min(READY_CAP[a.lv], unknown.length));
      // Every chosen word is at least as common in the library as every word left out.
      const f = (id: string) => lib.freq.get(id) ?? 0;
      for (const x of a.ready) for (const y of unknown.filter((u) => !a.ready.has(u))) expect(f(x)).toBeGreaterThanOrEqual(f(y));
    }
  });
});

describe('Feed models', () => {
  test('When Nearby is chosen (the default), then the next set favors sets sharing words with the one before and sets near 80% known, loosening as you scroll further (as in Flow 2.2)', () => {
    const shared = ['casa', 'perro', 'gato', 'mesa', 'silla', 'puerta'];
    const sets = [
      fakeSet('from', shared),
      fakeSet('near', [...shared.slice(0, 5), 'lluvia']),
      fakeSet('far', ['tren', 'viaje', 'mar', 'campo', 'montaña', 'pueblo']),
      fakeSet('far2', ['sopa', 'ajo', 'cebolla', 'receta', 'abuela', 'verdura']),
    ];
    const lib = new Library(sets);
    const none = new Set<string>();
    const count = (close: number, known: Set<string>) => {
      const r = seeded(3);
      const n: Record<string, number> = {};
      for (let i = 0; i < 1000; i++) {
        const k = pickSet(lib, known, 'near', 0, [], close, r);
        n[sets[k].id] = (n[sets[k].id] ?? 0) + 1;
      }
      return n;
    };
    // Shared words win when staying near.
    const near = count(0.7, none);
    expect(near.near).toBeGreaterThan(900);
    // Footing: with nothing shared, the set near 80% known wins over one you don't know at all.
    const known = ids(sets[2], ['tren', 'viaje', 'mar', 'campo', 'montaña']); // far: 5 of 6 known (83%)
    const lib2 = new Library([fakeSet('from', ['uno']), sets[2], sets[3]]);
    const r = seeded(9);
    let fit = 0;
    for (let i = 0; i < 1000; i++) if (pickSet(lib2, known, 'near', 0, [], 0.7, r) === 1) fit++;
    expect(fit).toBeGreaterThan(900);
    // Loosening: with no pull to stay near, other sets come up far more often.
    const loose = count(0, none);
    expect((loose.far ?? 0) + (loose.far2 ?? 0)).toBeGreaterThan((near.far ?? 0) + (near.far2 ?? 0) + 200);
  });

  test('When the feed picks a set, then it is never the set you just left or one of the two sets before it, when there are enough sets (as in Flow 2.2)', () => {
    const sets = Array.from({ length: 6 }, (_, k) => fakeSet(`s${k}`, [`w${k}`, 'casa']));
    const lib = new Library(sets);
    for (const pick of ['near', 'rand'] as const) {
      const r = seeded(11);
      let from = 0;
      const recent: number[] = [];
      for (let i = 0; i < 2000; i++) {
        const k = pickSet(lib, new Set(), pick, from, recent, 0.7, r);
        expect(k).not.toBe(from);
        expect(recent.slice(-2)).not.toContain(k);
        recent.push(k);
        from = k;
      }
    }
  });

  test('When “fully random” is chosen, then every set has an equal chance', () => {
    const sets = Array.from({ length: 5 }, (_, k) => fakeSet(`s${k}`, [`w${k}`]));
    const lib = new Library(sets);
    const r = seeded(5);
    const n = [0, 0, 0, 0, 0];
    for (let i = 0; i < 1000; i++) n[pickSet(lib, new Set(), 'rand', null, [], 0, r)]++;
    for (const c of n) expect(c).toBeGreaterThan(150), expect(c).toBeLessThan(250);
  });

  test('When there are only a few sets, then the feed still never repeats the same set back to back', () => {
    for (const size of [2, 3]) {
      const lib = new Library(SETS.slice(0, size));
      for (const pick of ['near', 'rand'] as const) {
        const r = seeded(size);
        let from = 0;
        const recent: number[] = [0];
        for (let i = 0; i < 1000; i++) {
          const k = pickSet(lib, new Set(), pick, from, recent, 0.7, r);
          expect(k).not.toBe(from);
          recent.push(k);
          from = k;
        }
      }
    }
  });
});

describe('Likely groupings', () => {
  test('When a word is held in any set, then its likely grouping never puts a phrase’s meaning on extra words, and never takes in a joining word like “y” or “pero” unless that word is part of the phrase', () => {
    const show = (id: string, n: number) => {
      const x = SETS.find((y) => y.id === id)!.sentences[n];
      return groupings(x).ties.map((t) => x.words.slice(t.a, t.b + 1).map((w) => w.word).join(' '));
    };
    // "Esta tarde llueve y no tengo ganas de salir."
    expect(show('es-0006', 0)).toEqual(['Esta tarde', 'llueve', 'y', 'no', 'tengo ganas de', 'salir']);
    // "Le digo que hoy no puedo, pero a lo mejor mañana."
    expect(show('es-0006', 4)).toEqual(['Le digo', 'que', 'hoy', 'no puedo', 'pero', 'a lo mejor', 'mañana']);
    let phrasesSeen = 0;
    for (const set of SETS)
      for (const x of set.sentences) {
        const { ties } = groupings(x);
        // Every word is in exactly one grouping, in order.
        expect(ties.flatMap((t) => Array.from({ length: t.b - t.a + 1 }, (_, k) => t.a + k))).toEqual(x.words.map((_, k) => k));
        for (const t of ties) {
          const p = (x.phrases ?? []).find((q) => q.start <= t.b && q.end >= t.a);
          if (p) {
            phrasesSeen++;
            expect([t.a, t.b], `${x.text}: ${p.text}`).toEqual([p.start, p.end]);
          } else if (t.b > t.a)
            for (let k = t.a; k <= t.b; k++) expect(JOINING.has(x.words[k].word.toLowerCase()), `${x.text}: ${x.words[k].word}`).toBe(false);
        }
      }
    expect(phrasesSeen).toBeGreaterThan(20);
  });
});

describe('Read-aloud', () => {
  const text = 'Hoy llueve sin parar, y prefiero quedarme en casa con un libro muy bueno.';
  const words = text.match(/\p{L}+/gu)!;

  test('When a sentence runs, then each phrase is up to about four words, always breaking at punctuation, never splitting a phrase meaning’s words or a small linking word from the word after it, and known words stay highlighted in it (as in Flow 2.2)', () => {
    // (Highlighting is checked in the browser; here, the grouping.)
    const s = { text, words: words.map((w) => ({ word: w, lemma: w.toLowerCase(), meaning: w })) };
    const ph = phrases(s, DEFAULT_PACE, seeded(1));
    expect(ph.flatMap((p) => p.words.map((w) => w.text))).toEqual(words);
    for (const p of ph) expect(p.words.length).toBeLessThanOrEqual(4);
    // A break always follows "parar," and no phrase carries punctuation inside it.
    expect(ph.some((p) => p.words[p.words.length - 1].text === 'parar')).toBe(true);
    for (const p of ph) for (const w of p.words.slice(0, -1)) expect(w.tail).not.toMatch(/[,;:.!?]/);
    // A linking word leans on the next word, and a phrase meaning's words stay together.
    const g = phrases(
      {
        text: 'Le digo que a lo mejor voy mañana con la familia.',
        words: 'Le digo que a lo mejor voy mañana con la familia'.split(' ').map((w) => ({ word: w, lemma: w.toLowerCase(), meaning: w })),
        phrases: [
          { start: 0, end: 1, text: 'Le digo', meaning: 'I tell him' },
          { start: 3, end: 5, text: 'a lo mejor', meaning: 'maybe' },
        ],
      },
      DEFAULT_PACE,
      seeded(1),
    ).map((p) => p.words.map((w) => w.text).join(' '));
    expect(g).toEqual(['Le digo', 'que a lo mejor', 'voy mañana', 'con la familia']);
    let splitLinking = 0;
    let phraseCount = 0;
    for (const set of SETS)
      for (const x of set.sentences) {
        const all = phrases(x, DEFAULT_PACE);
        expect(all.flatMap((p) => p.words.map((w) => w.i))).toEqual(splitWords(x).filter((y) => typeof y !== 'string').map((y) => (y as { i: number }).i));
        const { chunks } = groupings(x);
        for (const p of all) {
          // Up to four words, unless one grouping is longer on its own.
          const a = p.words[0].i;
          const b = p.words[p.words.length - 1].i;
          expect(p.words.length <= 4 || chunks.some((c) => c.a === a && c.b === b), `${x.text}: ${p.words.map((w) => w.text).join(' ')}`).toBe(true);
          // Never ends on a small linking word that has a word after it in the same clause.
          const last = p.words[p.words.length - 1];
          if (b < x.words.length - 1 && LINKING.has(last.text.toLowerCase()) && !/[,;:()—–"«».!?]/.test(last.tail)) {
            const phrase = (x.phrases ?? []).find((q) => b >= q.start && b <= q.end);
            if (!phrase) splitLinking++;
          }
        }
        for (const q of x.phrases ?? []) {
          phraseCount++;
          expect(all.some((p) => p.words[0].i <= q.start && p.words[p.words.length - 1].i >= q.end), `${x.text}: ${q.text} kept together`).toBe(true);
        }
      }
    expect(splitLinking).toBe(0);
    expect(phraseCount).toBeGreaterThan(20);
  });

  const makeRun = (opts: { inOrder: boolean; headStart: boolean }, n = 6, start = 0, seed = 1) =>
    new AloudRun(
      n,
      opts,
      start,
      () => [400, 500, 300],
      () => 3000,
      () => {},
      seeded(seed),
    );

  /** Run until the next sentence starts. */
  const untilNextRun = (a: AloudRun) => {
    const before = a.runs.length;
    for (let t = 0; t < 60_000 && a.runs.length === before; t += 50) a.advance(50);
  };

  test('When “in order” is on, then sentences run first to last in read-aloud too', () => {
    const a = makeRun({ inOrder: true, headStart: false }, 6, 2);
    a.advance(COUNT_MS + 1);
    for (let k = 0; k < 14; k++) untilNextRun(a);
    expect(a.runs).toEqual([2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0, 1, 2, 3, 4]);
  });

  test('When you pause or the idle pause appears during a run, then on resume the sentence runs again from its start (as in Flow 2.2)', () => {
    const a = makeRun({ inOrder: false, headStart: false });
    a.advance(COUNT_MS + 900); // into the run, second phrase showing
    const s = a.sentence;
    expect(a.snapshot().phrase).toBe(1);
    a.halt();
    a.advance(60_000);
    expect(a.phase).toBe('halted');
    a.resume();
    expect(a.sentence).toBe(s);
    expect(a.runs.slice(-2)).toEqual([s, s]);
    a.advance(260);
    expect(a.snapshot().phrase).toBe(0); // from its start
  });

  test('When a read-aloud run gets no touch for 5 minutes, then the idle pause appears', () => {
    const a = makeRun({ inOrder: false, headStart: false });
    let t = 0;
    while (!a.idle && t < ALOUD_IDLE_MS + 10_000) {
      a.advance(250);
      t += 250;
    }
    expect(a.idle).toBe(true);
    expect(t).toBeGreaterThanOrEqual(ALOUD_IDLE_MS);
    expect(t).toBeLessThanOrEqual(ALOUD_IDLE_MS + 250);
    // A touch keeps it going.
    const b = makeRun({ inOrder: false, headStart: false });
    for (let m = 0; m < 12; m++) {
      b.advance(4 * 60_000);
      expect(b.idle).toBe(false);
      b.touch();
    }
  });

  test('When “head start” is on, then the previous sentence’s echo moves up and stays while the next run starts below it, and Check opens the previous sentence (as in Flow 2.2)', () => {
    const a = makeRun({ inOrder: true, headStart: true });
    a.advance(COUNT_MS + 1);
    untilNextRun(a); // sentence 0 ran; sentence 1 is running now
    const snap = a.snapshot();
    expect(snap.sentence).toBe(1);
    expect(snap.echo).toMatchObject({ sentence: 0, on: true, up: true });
    expect(snap.low).toBe(true);
    expect(a.canCheck).toBe(true);
    a.check();
    expect(a.snapshot().checking).toBe(0);
  });
});
