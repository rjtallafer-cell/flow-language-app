import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { Player, type EngineSet } from '../../src/engine/player';
import { SentenceOrder } from '../../src/engine/order';
import {
  ALOUD_IDLE_MS,
  DEFAULT_PACE,
  IDLE_MS,
  PACE_MAX,
  PACE_MIN,
  SPREAD_MAX,
  SPREAD_MIN,
  stayMs,
  stayRange,
  wordCount,
} from '../../src/engine/timing';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Set engine").
// The engine runs on simulated time, so hours of playing take milliseconds.

const released = Object.keys(JSON.parse(readFileSync('content/released.json', 'utf8')));
const SETS: EngineSet[] = released.map((id) => JSON.parse(readFileSync(`content/sets/${id}.json`, 'utf8')));
const settings = { pace: DEFAULT_PACE, inOrder: false };

/** Seeded random numbers, so a failing run can be repeated exactly. */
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

/** Let the player run untouched until the next sentence shows (stops early if it goes idle). */
function untilNextSentence(p: Player) {
  const before = p.shown.length;
  while (p.shown.length === before && p.phase !== 'idle') p.advance(p.snapshot().remainingMs + 1);
}

/** Play untouched until the next sentence shows, tapping away the idle pause if it comes. */
function play(p: Player) {
  const before = p.shown.length;
  while (p.shown.length === before) {
    if (p.phase === 'idle') p.resume();
    untilNextSentence(p);
  }
}

/** Let exactly one thing happen: the title or sentence ends (or the idle pause comes). */
function step(p: Player) {
  p.advance(p.snapshot().remainingMs + 0.01);
}

describe('Set engine', () => {
  test('When a set plays, then its sentences come in random order, and over many runs every sentence appears roughly equally', () => {
    const set = SETS[0];
    const n = set.sentences.length;
    const runs = 1000;
    const firstCounts = new Array(n).fill(0);
    const allCounts = new Array(n).fill(0);
    const orders = new Set<string>();
    for (let r = 0; r < runs; r++) {
      const p = new Player([set], settings, 0, seeded(r + 1));
      const order: number[] = [];
      for (let k = 0; k < n * 3; k++) {
        untilNextSentence(p);
        p.touch(); // keep the idle pause away; one set only, so it cycles
        order.push(p.sentence);
      }
      orders.add(order.slice(0, n).join(','));
      firstCounts[order[0]]++;
      order.forEach((i) => allCounts[i]++);
    }
    // Random: nearly every run's order differs.
    expect(orders.size).toBeGreaterThan(runs * 0.9);
    // Every sentence opens a run roughly as often as any other (expected runs/n each).
    for (const c of firstCounts) expect(Math.abs(c - runs / n)).toBeLessThan((runs / n) * 0.4);
    // Over all showings, every sentence appears equally often.
    for (const c of allCounts) expect(c).toBe(runs * 3);
  });

  test('When a set plays, then the same sentence never shows twice in a row', () => {
    for (let r = 0; r < 300; r++) {
      const rand = seeded(1000 + r);
      const p = new Player(SETS, settings, r % SETS.length, rand);
      for (let k = 0; k < 120; k++) {
        // Mix untouched playing, the next button and the back button.
        const roll = rand();
        if (roll < 0.15) p.next();
        else if (roll < 0.25) p.prev();
        else play(p);
        if (p.phase === 'idle') p.resume();
      }
      // Every sentence that came on screen, in order: no two the same back to back within a set.
      expect(p.shown.length).toBeGreaterThan(100);
      for (let k = 1; k < p.shown.length; k++)
        if (p.shown[k][0] === p.shown[k - 1][0]) expect(p.shown[k][1]).not.toBe(p.shown[k - 1][1]);
    }
  });

  test('When “in order” is on in settings, then sentences play first to last, every time', () => {
    for (let r = 0; r < 50; r++) {
      const p = new Player(SETS, { ...settings, inOrder: true }, r % SETS.length, seeded(r + 7));
      // Untouched: each set plays first to last, then the next set starts again from its first sentence.
      let previousSet = -1;
      for (let setsPlayed = 0; setsPlayed < 6; setsPlayed++) {
        play(p);
        const k = p.setIndex;
        expect(k).not.toBe(previousSet);
        expect(p.sentence).toBe(0);
        const n = SETS[k].sentences.length;
        for (let i = 1; i < n; i++) {
          play(p);
          expect([p.setIndex, p.sentence]).toEqual([k, i]);
        }
        previousSet = k;
      }
      // Staying on a set: it loops first to last.
      p.touch();
      const k = p.setIndex;
      const n = SETS[k].sentences.length;
      let expected = (p.sentence + 1) % n;
      for (let i = 0; i < n * 3; i++) {
        untilNextSentence(p);
        p.touch();
        expect([p.setIndex, p.sentence]).toEqual([k, expected]);
        expected = (expected + 1) % n;
      }
    }
  });

  test('When nothing is touched, then each sentence stays (1.8 s + 0.42 s per word) × a random 0.7–1.45, divided by pace, never outside that range', () => {
    // The formula itself, at the ends of the random spread.
    const text = 'Hoy llueve sin parar y prefiero quedarme en casa.'; // 9 words
    expect(wordCount(text)).toBe(9);
    expect(stayMs(text, { pace: 1 }, () => 0)).toBeCloseTo((1800 + 420 * 9) * 0.7, 6);
    expect(stayMs(text, { pace: 1 }, () => 0.999999)).toBeCloseTo((1800 + 420 * 9) * 1.45, 1);
    expect(stayMs(text, { pace: 0.9 }, () => 0.5)).toBeCloseTo(((1800 + 420 * 9) * (0.7 + 0.5 * 0.75)) / 0.9, 6);

    // Measured: 1,000 untouched sentences per pace, timed in 10 ms steps by how long each actually stayed on screen.
    for (const pace of [PACE_MIN, DEFAULT_PACE, 1, PACE_MAX]) {
      const p = new Player(SETS, { ...settings, pace }, 0, seeded(Math.round(pace * 100)));
      let lowest = Infinity;
      let highest = 0;
      let measured = 0;
      let count = p.shown.length;
      let fresh = false; // a sentence we saw start
      while (measured < 1000) {
        if (p.phase === 'idle') {
          p.resume(); // the pause interrupted a sentence: don't measure that one
          fresh = false;
          continue;
        }
        if (p.phase === 'title' || !fresh) {
          p.advance(10);
          if (p.shown.length !== count) {
            count = p.shown.length;
            fresh = p.phase === 'sentence';
          }
          continue;
        }
        const [si, i] = p.shown.at(-1)!;
        const text = SETS[si].sentences[i].text;
        let stayed = 0;
        while (p.shown.length === count && p.phase === 'sentence') {
          p.advance(10);
          stayed += 10;
        }
        if (p.snapshot().phase !== 'idle') {
          const [min, max] = stayRange(text, { pace });
          expect(stayed).toBeGreaterThanOrEqual(min - 10);
          expect(stayed).toBeLessThanOrEqual(max + 10);
          const spread = (stayed * pace) / (1800 + 420 * wordCount(text));
          lowest = Math.min(lowest, spread);
          highest = Math.max(highest, spread);
          measured++;
        }
        count = p.shown.length;
        fresh = p.phase === 'sentence';
      }
      // The randomness really covers the agreed range, not just part of it.
      expect(lowest).toBeLessThan(SPREAD_MIN + 0.05);
      expect(highest).toBeGreaterThan(SPREAD_MAX - 0.05);
    }
  });

  test('When sound is on, then each sentence stays 1.2 s longer before the random spread and pace are applied', () => {
    for (const set of SETS)
      for (const { text } of set.sentences)
        for (const pace of [PACE_MIN, DEFAULT_PACE, PACE_MAX])
          for (const r of [0, 0.37, 0.81]) {
            const off = stayMs(text, { pace, sound: false }, () => r);
            const on = stayMs(text, { pace, sound: true }, () => r);
            const spread = SPREAD_MIN + r * (SPREAD_MAX - SPREAD_MIN);
            expect(on - off).toBeCloseTo((1200 * spread) / pace, 6);
          }
    // And the engine uses it when sound is on.
    const p = new Player(SETS, { ...settings, sound: true }, 0, () => 0);
    untilNextSentence(p);
    const text = SETS[p.setIndex].sentences[p.sentence].text;
    expect(p.currentDuration).toBeCloseTo(((1800 + 420 * wordCount(text) + 1200) * 0.7) / DEFAULT_PACE, 6);
  });

  test('When you move the pace slider (0.6× to 1.6×), then higher pace makes sentences stay less long and lower pace longer', () => {
    const paces = [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6];
    for (const set of SETS)
      for (const { text } of set.sentences) {
        const ranges = paces.map((pace) => stayRange(text, { pace }));
        for (let k = 1; k < ranges.length; k++) {
          expect(ranges[k][0]).toBeLessThan(ranges[k - 1][0]);
          expect(ranges[k][1]).toBeLessThan(ranges[k - 1][1]);
        }
        // At 1.6× a sentence stays 0.6/1.6 as long as at 0.6×.
        expect(ranges.at(-1)![0] / ranges[0][0]).toBeCloseTo(0.6 / 1.6, 6);
      }
    // Moving the slider while playing changes the very next sentence.
    const p = new Player(SETS, settings, 0, () => 0.5);
    untilNextSentence(p);
    p.updateSettings({ pace: 1.6 });
    untilNextSentence(p);
    const text = SETS[p.setIndex].sentences[p.sentence].text;
    expect(p.currentDuration).toBeCloseTo(stayMs(text, { pace: 1.6 }, () => 0.5), 6);
  });

  test('When an untouched set has shown each of its sentences once, then the next set starts, never the same set back to back', () => {
    let transitions = 0;
    for (let r = 0; r < 200 && transitions < 1000; r++) {
      const p = new Player(SETS, settings, r % SETS.length, seeded(5000 + r));
      for (let s = 0; s < 8; s++) {
        const k = p.setIndex;
        const n = SETS[k].sentences.length;
        expect(p.phase).toBe('title');
        const seen: number[] = [];
        while (p.setIndex === k) {
          if (p.phase === 'idle') p.resume();
          const before = p.shown.length;
          step(p);
          if (p.setIndex === k && p.shown.length > before) seen.push(p.sentence);
        }
        // Each sentence exactly once, then a different set, starting with its title.
        expect(seen.length).toBe(n);
        expect(new Set(seen).size).toBe(n);
        expect(p.setIndex).not.toBe(k);
        expect(p.phase).toBe('title');
        transitions++;
      }
    }
    expect(transitions).toBe(1000);
  });

  test('When you interact with a set, then it stays on that set and cycles it indefinitely until you move on', () => {
    for (let r = 0; r < 100; r++) {
      const p = new Player(SETS, settings, r % SETS.length, seeded(9000 + r));
      untilNextSentence(p);
      untilNextSentence(p);
      p.touch();
      const k = p.setIndex;
      const n = SETS[k].sentences.length;
      const counts = new Array(n).fill(0);
      // Two simulated hours, touching about once a minute (inside the 90-second idle limit).
      for (let t = 0; t < 2 * 60 * 60 * 1000; t += 60_000) {
        const from = p.shown.length;
        p.advance(60_000);
        p.touch();
        expect(p.phase).not.toBe('idle');
        expect(p.setIndex).toBe(k);
        for (const [si, i] of p.shown.slice(from)) {
          expect(si).toBe(k);
          counts[i]++;
        }
      }
      // It kept cycling through every sentence of the set.
      for (const c of counts) expect(c).toBeGreaterThan(50);
    }
  });

  test('When 90 seconds pass with no touch, then the idle pause screen appears, and only a tap resumes', () => {
    const p = new Player(SETS, settings, 0, seeded(3));
    p.advance(IDLE_MS - 1);
    expect(p.phase).not.toBe('idle');
    p.advance(1);
    expect(p.phase).toBe('idle');
    // Nothing moves while paused, however long it waits, and the buttons do nothing.
    const frozen = JSON.stringify([p.setIndex, p.sentence, p.shown.length]);
    p.advance(24 * 60 * 60 * 1000);
    p.next();
    p.prev();
    p.touch();
    expect(p.phase).toBe('idle');
    expect(JSON.stringify([p.setIndex, p.sentence, p.shown.length])).toBe(frozen);
    // A tap resumes where it left off, and the 90 seconds start over.
    p.resume();
    expect(p.phase).not.toBe('idle');
    expect(JSON.stringify([p.setIndex, p.sentence, p.shown.length])).toBe(frozen);
    p.advance(IDLE_MS - 1);
    expect(p.phase).not.toBe('idle');
    p.advance(1);
    expect(p.phase).toBe('idle');
    // Read-aloud's 5-minute limit belongs to the read-aloud step; it is only defined here.
    expect(ALOUD_IDLE_MS).toBe(5 * 60 * 1000);
  });

  test('When a set you were staying on gets no touch for 90 seconds, then it also falls into the idle pause', () => {
    for (let r = 0; r < 50; r++) {
      const p = new Player(SETS, settings, r % SETS.length, seeded(700 + r));
      p.advance(20_000);
      p.next(); // staying on the set from here
      expect(p.engaged).toBe(true);
      const k = p.setIndex;
      p.advance(IDLE_MS - 1);
      expect(p.phase).toBe('sentence');
      expect(p.setIndex).toBe(k);
      p.advance(1);
      expect(p.phase).toBe('idle');
      p.resume();
      expect(p.setIndex).toBe(k);
      expect(p.engaged).toBe(true);
    }
  });

  test('Sentence order helper never repeats the sentence just shown, even after going back', () => {
    // Supporting test for "never shows twice in a row": the back button can leave the order in any state.
    for (let r = 0; r < 500; r++) {
      const rand = seeded(r);
      const o = new SentenceOrder(6, false, rand);
      let last = o.next();
      for (let k = 0; k < 60; k++) {
        if (rand() < 0.2) {
          last = Math.floor(rand() * 6);
          o.current(last);
        }
        const n = o.next();
        expect(n).not.toBe(last);
        last = n;
      }
    }
  });
});
