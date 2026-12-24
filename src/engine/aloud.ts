// Reading aloud, converted from Flow 2.2: three soft beats, then each sentence arrives a phrase at a time at
// speaking pace for you to read aloud, then leaves only a faint echo. Pure logic driven by advance(ms).
import { SentenceOrder } from './order';
import { ALOUD_IDLE_MS, CHECK_MS, LEAVE_MS } from './timing';

export const COUNT_MS = 1700; // the three beats
const FIRST_PHRASE_MS = 250;
const PHRASE_GAP_MS = 160;
const OUT_MS = 300;
const HEAD_START_MS = 450;
const AFTER_FADE_MS = 500;

export type AloudPhase = 'count' | 'run' | 'rest' | 'halted';

export interface AloudOptions {
  inOrder: boolean;
  headStart: boolean;
}

export interface AloudSnapshot {
  phase: AloudPhase;
  sentence: number;
  phrase: number; // the phrase on screen, -1 for none
  phraseOut: boolean;
  low: boolean; // head start: the run sits lower, under the echo
  echo: { sentence: number; on: boolean; leaving: boolean; up: boolean } | null;
  checking: number | null; // the sentence Check shows
  canCheck: boolean;
  idle: boolean;
  version: number;
}

export class AloudRun {
  phase: AloudPhase = 'count';
  sentence: number;
  idle = false;
  /** Every sentence run so far, in order. */
  readonly runs: number[] = [];
  private phrase = -1;
  private phraseOut = true;
  private low = false;
  private echo: AloudSnapshot['echo'] = null;
  private checking: number | null = null;
  private wasRun = false;
  private prevI: number | null = null; // head start: the sentence whose echo stays up
  private hist: number[] = [];
  private t = 0;
  private sinceTouch = 0;
  private events: { at: number; fn: () => void }[] = [];
  private order: SentenceOrder;
  private version = 0;

  constructor(
    private readonly count: number,
    private opts: AloudOptions,
    start: number,
    private readonly phraseTimes: (i: number) => number[],
    private readonly stayFor: (i: number) => number,
    private readonly onRun: (i: number) => void = () => {},
    random: () => number = Math.random,
  ) {
    this.sentence = start;
    this.order = new SentenceOrder(count, false, random);
    this.order.current(start);
    this.later(COUNT_MS, () => this.run());
  }

  snapshot(): AloudSnapshot {
    return {
      phase: this.phase,
      sentence: this.sentence,
      phrase: this.phrase,
      phraseOut: this.phraseOut,
      low: this.low,
      echo: this.echo && { ...this.echo },
      checking: this.checking,
      canCheck: this.canCheck,
      idle: this.idle,
      version: this.version,
    };
  }

  /** Check works once a run has ended, or during a run with head start (it shows the previous sentence). */
  get canCheck() {
    if (this.checking !== null) return true;
    return this.phase === 'rest' || (this.phase === 'run' && this.opts.headStart && this.prevI !== null);
  }

  setOptions(o: Partial<AloudOptions>) {
    this.opts = { ...this.opts, ...o };
  }

  advance(ms: number) {
    if (this.phase === 'halted') return;
    const end = this.t + ms;
    for (;;) {
      this.events.sort((a, b) => a.at - b.at);
      const ev = this.events[0];
      const idleAt = this.t + (ALOUD_IDLE_MS - this.sinceTouch);
      if (idleAt <= end && (!ev || idleAt <= ev.at)) {
        this.sinceTouch += idleAt - this.t;
        this.t = idleAt;
        this.idle = true;
        this.halt();
        this.t = end;
        return;
      }
      if (!ev || ev.at > end) break;
      this.sinceTouch += ev.at - this.t;
      this.t = ev.at;
      this.events.shift();
      ev.fn();
      if ((this.phase as AloudPhase) === 'halted') {
        this.t = end;
        return;
      }
    }
    this.sinceTouch += end - this.t;
    this.t = end;
  }

  touch() {
    this.sinceTouch = 0;
  }

  /** Pause: everything stops; on resume the sentence runs again from its start. */
  halt() {
    this.clear();
    this.closeCheck(true);
    this.phraseOut = true;
    this.phase = 'halted';
    this.bump();
  }

  resume() {
    if (this.phase !== 'halted') return;
    this.idle = false;
    this.sinceTouch = 0;
    this.run();
  }

  next() {
    this.touch();
    this.closeCheck(true);
    this.prevI = null;
    this.step();
  }

  back() {
    this.touch();
    this.closeCheck(true);
    this.prevI = null;
    const i = this.hist.pop();
    if (i !== undefined) {
      this.sentence = i;
      this.order.current(i);
    }
    this.run();
  }

  /** Check: the whole sentence for 7 seconds, with Hear it; tapping Check again closes it. */
  check() {
    this.touch();
    if (this.checking !== null) {
      this.closeCheck(false);
      return;
    }
    if (!this.canCheck) return;
    this.wasRun = this.phase === 'run';
    this.checking = this.wasRun ? this.prevI : this.sentence;
    this.clear();
    if (this.echo) this.echo = { ...this.echo, on: false, leaving: false };
    this.phraseOut = true;
    this.later(CHECK_MS, this.closer);
    this.bump();
  }

  /** Keep Check open (Hear it was pressed). */
  extendCheck() {
    if (this.checking === null) return;
    this.events = this.events.filter((e) => e.fn !== this.closer);
    this.later(CHECK_MS, this.closer);
  }

  private closer = () => this.closeCheck(false);

  private closeCheck(silent: boolean) {
    if (this.checking === null) return;
    this.checking = null;
    this.clear();
    this.bump();
    if (silent) return;
    if (this.echo) this.echo = { ...this.echo, on: true };
    if (this.wasRun) return this.run();
    if (this.opts.headStart) {
      this.prevI = this.sentence;
      if (this.echo) this.echo.up = true;
      this.later(HEAD_START_MS, () => this.step());
      return;
    }
    this.fade(this.stayFor(this.sentence) * 0.6);
  }

  private run() {
    this.clear();
    this.phase = 'run';
    const headStart = this.opts.headStart && this.prevI !== null;
    if (!headStart) {
      this.echo = null;
      this.low = false;
    }
    this.runs.push(this.sentence);
    this.onRun(this.sentence);
    let t = FIRST_PHRASE_MS;
    this.phraseTimes(this.sentence).forEach((ms, k) => {
      this.later(t, () => {
        this.phrase = k;
        this.phraseOut = false;
        this.bump();
      });
      t += ms + PHRASE_GAP_MS;
    });
    this.later(t, () => {
      this.phraseOut = true;
      this.bump();
    });
    this.later(t + OUT_MS, () => this.rest());
    this.bump();
  }

  private rest() {
    this.phase = 'rest';
    this.phrase = -1;
    this.echo = { sentence: this.sentence, on: true, leaving: false, up: false };
    if (this.opts.headStart) {
      this.prevI = this.sentence;
      this.echo.up = true;
      this.low = true;
      this.later(HEAD_START_MS, () => this.step());
    } else {
      this.prevI = null;
      this.low = false;
      this.fade(this.stayFor(this.sentence));
    }
    this.bump();
  }

  private fade(d: number) {
    this.later(Math.max(0, d - LEAVE_MS), () => {
      if (this.echo) this.echo.leaving = true;
      this.bump();
    });
    this.later(d, () => {
      if (this.echo) this.echo = { ...this.echo, on: false, leaving: false };
      this.bump();
      this.later(AFTER_FADE_MS, () => this.step());
    });
  }

  private step() {
    this.hist.push(this.sentence);
    this.sentence = this.opts.inOrder ? (this.sentence + 1) % this.count : this.order.next();
    if (this.opts.inOrder) this.order.current(this.sentence);
    this.run();
  }

  private later(ms: number, fn: () => void) {
    this.events.push({ at: this.t + ms, fn });
  }

  private clear() {
    this.events = [];
  }

  private bump() {
    this.version++;
  }
}
