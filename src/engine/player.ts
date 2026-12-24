// The set engine: which set and sentence are showing, when they change, and when the idle pause comes.
// Pure logic driven by advance(ms), so tests can run it for hours of simulated time in an instant.
import { SentenceOrder } from './order';
import { CHECK_LINGER_MS, IDLE_MS, RESUME_MIN_MS, TITLE_MS, stayMs } from './timing';

const EPS = 1e-6;

export interface EngineSet {
  sentences: { text: string }[];
}

export type Phase = 'title' | 'sentence' | 'idle';

export interface PlayerSettings {
  pace: number;
  inOrder: boolean;
  sound?: boolean;
}

export interface Snapshot {
  setIndex: number;
  sentence: number; // -1 while the title plays
  phase: Phase;
  engaged: boolean;
  paused: boolean; // Pause pressed: the sentence stays until Play
  checking: boolean; // Check is open
  remainingMs: number; // time left in the current title or sentence
  shownCount: number; // how many sentences have been shown so far
  version: number;
}

export class Player {
  setIndex: number;
  sentence = -1;
  phase: Phase = 'title';
  engaged = false;
  paused = false;
  checking = false;
  /** Every sentence shown so far, in order, as [set, sentence] (used by tests and later by history). */
  readonly shown: [number, number][] = [];

  private elapsed = 0;
  private dur = TITLE_MS;
  private sinceTouch = 0;
  private resumeTo: Phase = 'title';
  private seen = new Set<number>();
  private back: number[] = [];
  private order: SentenceOrder;
  private version = 0;
  private checkLeft = 0;
  private first: number | null;
  /** Which set comes next when an untouched set has shown all its sentences (the feed model). */
  pickNext: (from: number) => number;

  constructor(
    private readonly sets: EngineSet[],
    private settings: PlayerSettings,
    startSet = 0,
    private readonly random: () => number = Math.random,
    firstSentence: number | null = null,
  ) {
    this.setIndex = startSet;
    this.first = firstSentence;
    this.order = this.newOrder();
    this.pickNext = (from) => {
      const k = Math.floor(this.random() * (this.sets.length - 1));
      return k >= from ? k + 1 : k;
    };
  }

  snapshot(): Snapshot {
    return {
      setIndex: this.setIndex,
      sentence: this.sentence,
      phase: this.phase,
      engaged: this.engaged,
      paused: this.paused,
      checking: this.checking,
      remainingMs: Math.max(0, this.dur - this.elapsed),
      shownCount: this.shown.length,
      version: this.version,
    };
  }

  /** Whether "back" has a sentence to return to. */
  get canGoBack() {
    return this.back.length > 0;
  }

  /** Duration of the sentence or title now showing (for tests). */
  get currentDuration() {
    return this.dur;
  }

  updateSettings(s: Partial<PlayerSettings>) {
    this.settings = { ...this.settings, ...s };
    if (s.inOrder !== undefined) this.order.setInOrder(s.inOrder);
  }

  /** Let time pass. Nothing moves while the idle pause shows or while paused. */
  advance(ms: number) {
    if (this.paused) return;
    let left = ms;
    while (left > 0 && this.phase !== 'idle') {
      const toEnd = this.dur - this.elapsed;
      const toIdle = IDLE_MS - this.sinceTouch;
      const toCheckEnd = this.checking ? this.checkLeft : Infinity;
      const step = Math.min(left, toEnd, toIdle, toCheckEnd);
      this.elapsed += step;
      this.sinceTouch += step;
      if (this.checking) this.checkLeft -= step;
      left -= step;
      // (A tiny tolerance keeps rounding in long runs of added-up times from delaying an event.)
      if (this.sinceTouch >= IDLE_MS - EPS) this.goIdle();
      else if (this.checking && this.checkLeft <= EPS) this.closeCheck();
      else if (this.elapsed >= this.dur - EPS) this.finish();
    }
  }

  /** Any touch on the set: the set is now held and cycles until you move on. */
  touch() {
    if (this.phase === 'idle') return;
    this.sinceTouch = 0;
    if (!this.engaged) {
      this.engaged = true;
      this.bump();
    }
  }

  /** Keep the sentence on screen at least this much longer. */
  engage(ms: number) {
    if (this.phase !== 'sentence') return;
    this.dur = Math.max(this.dur, this.elapsed + ms);
    this.bump();
  }

  /** Check opens for `ms`; the sentence doesn't move on while it's open (as in Flow 2.2). */
  openCheck(ms: number) {
    if (this.phase !== 'sentence') return;
    this.touch();
    this.checking = true;
    this.checkLeft = ms;
    this.engage(ms + CHECK_LINGER_MS);
  }

  /** Keep Check open at least `ms` longer (a held word, a replay). */
  extendCheck(ms: number, stay = ms) {
    if (!this.checking) return;
    this.checkLeft = Math.max(this.checkLeft, ms);
    this.engage(Math.max(stay, ms + CHECK_LINGER_MS));
  }

  /** When Check closes, the sentence gets a full fresh stay before moving on (as in Flow 2.2). */
  closeCheck() {
    if (!this.checking) return;
    this.checking = false;
    this.checkLeft = 0;
    this.engage(stayMs(this.sets[this.setIndex].sentences[this.sentence].text, this.settings, this.random));
  }

  /** The "another sentence" button. */
  next() {
    if (this.phase === 'idle') return;
    this.touch();
    this.showSentence(this.order.next(), true);
  }

  /** The "previous sentence" button. */
  prev() {
    if (this.phase === 'idle') return;
    this.touch();
    const i = this.back.pop();
    if (i === undefined) return;
    this.order.current(i);
    this.showSentence(i, false);
  }

  /** The Pause / Play button. Pausing holds the sentence (and the idle pause can't come);
   *  on Play the sentence gets at least a few seconds more before it moves on. */
  togglePause() {
    if (this.phase !== 'sentence') return;
    this.touch();
    this.paused = !this.paused;
    if (!this.paused) this.elapsed = Math.min(this.elapsed, Math.max(0, this.dur - RESUME_MIN_MS));
    this.bump();
  }

  /** Only a tap resumes from the idle pause. */
  resume() {
    if (this.phase !== 'idle') return;
    this.phase = this.resumeTo;
    this.sinceTouch = 0;
    this.bump();
  }

  private newOrder() {
    return new SentenceOrder(this.sets[this.setIndex].sentences.length, this.settings.inOrder, this.random);
  }

  private bump() {
    this.version++;
  }

  private goIdle() {
    this.resumeTo = this.phase;
    this.phase = 'idle';
    this.bump();
  }

  private finish() {
    const count = this.sets[this.setIndex].sentences.length;
    if (this.phase === 'sentence' && !this.engaged && this.seen.size >= count && this.sets.length > 1) {
      this.startSet(this.pickNext(this.setIndex));
    } else if (this.phase === 'title' && this.first !== null && this.first < count) {
      const i = this.first;
      this.first = null;
      this.order.current(i);
      this.showSentence(i, true);
    } else {
      this.showSentence(this.order.next(), true);
    }
  }

  private startSet(k: number) {
    this.setIndex = k;
    this.sentence = -1;
    this.phase = 'title';
    this.engaged = false;
    this.elapsed = 0;
    this.dur = TITLE_MS;
    this.seen = new Set();
    this.first = null;
    this.back = [];
    this.order = this.newOrder();
    this.bump();
  }

  private showSentence(i: number, forward: boolean) {
    this.checking = false;
    this.checkLeft = 0;
    if (forward && this.sentence >= 0) this.back.push(this.sentence);
    this.sentence = i;
    this.phase = 'sentence';
    this.seen.add(i);
    this.shown.push([this.setIndex, i]);
    this.elapsed = 0;
    this.dur = stayMs(this.sets[this.setIndex].sentences[i].text, this.settings, this.random);
    this.bump();
  }
}
