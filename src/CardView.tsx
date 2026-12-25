import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { FlowSet } from './content';
import type { Settings } from './db';
import { useIsComputer } from './device';
import { AloudRun, type AloudSnapshot } from './engine/aloud';
import { Player, type Snapshot } from './engine/player';
import { CHECK_MS, ENGAGE_MS, HOLD_MS, LEAVE_MS, SOUND_CHECK_MS, TIP_MS, TITLE_PEEK_MS, stayMs } from './engine/timing';
import { SentenceText, sentenceIds, type TextMode } from './SentenceText';
import { hush, speak } from './speech';
import { DEPTH_NAMES, idOf, phrases, type Library, type Phrase } from './words';

const LANGUAGE_NAMES: Record<string, string> = { es: 'Español' };

// Look-and-feel values from the changing-sentences sample (not plan decisions).
const SWIPE_AREA = 0.2; // swiping works above the card and on its top fifth
const SWIPE_DISTANCE = 55; // px a slow swipe must travel to change the sentence
const SWIPE_FLICK = { distance: 22, speed: 0.35 }; // or a short, quick flick (px, px per ms)
const SLIDE_OUT_MS = 220; // a button press: the old sentence slides out before the new one comes in
const FLY_OFF_MS = 170; // a swipe: the sentence flies off the way it was pushed
const SINK_MS = 330; // leaving the card: it sinks back into the feed (as in Flow 2.2)

export const SPK_ON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
export const SPK_OFF = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const SAY = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M4 14.5c0-3.2 1.6-5.6 4.4-6.9l.8 1.4C7.6 10 6.9 11.2 6.8 12.6H9v5.4H4z" fill="currentColor" />
    <path d="M14.3 9.2a5 5 0 0 1 0 5.6M17 7a8.4 8.4 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

export const Bars = ({ level }: { level: number }) => (
  <span className="bars" aria-hidden="true">
    {[1, 2, 3, 4].map((i) => (
      <i key={i} className={i <= level ? 'on' : ''} />
    ))}
  </span>
);

interface Props {
  sets: FlowSet[];
  lib: Library;
  startSet: number;
  startSentence: number | null;
  settings: Settings;
  known: Set<string>;
  onToggleKnown: (language: string, lemma: string) => void;
  onSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  pickNext: (from: number) => number;
  onMet: (ids: string[]) => void;
  onVisit: (setIndex: number, sentence: number) => void;
  /** Tap outside the card: back to the feed, with this set first. */
  onExit: (setIndex: number, sentence: number) => void;
  /** Home: back to the start screen, with this set waiting behind Start. */
  onHome: (setIndex: number) => void;
}

interface View {
  snap: Snapshot;
  aloud: AloudSnapshot | null;
  leaving: boolean;
  peek: boolean;
}

type Dir = 'next' | 'back';

interface Drag {
  x: number;
  y: number;
  t: number;
  inArea: boolean;
  dragging: boolean;
  dx: number;
  id: number;
}

// The card view: the set sits on a stacked card. The title plays first, then shrinks to the top; once you're
// staying on the set it fades, and comes back on tap or hover. Changing sentences takes a reach on purpose.
// Converted from Flow 2.2: the depth label and Check, sound and listening, reading aloud, and the way home.
export function CardView(props: Props) {
  const { sets, lib, startSet, startSentence, settings, known, onToggleKnown, onSetting } = props;
  const playerRef = useRef<Player | null>(null);
  if (!playerRef.current) playerRef.current = new Player(sets, settings, startSet, Math.random, startSentence);
  const player = playerRef.current;
  player.pickNext = props.pickNext;
  const computer = useIsComputer();
  const showButtons = computer || settings.phoneControls === 'buttons';
  const sound = settings.sound;
  const cb = useRef(props);
  cb.current = props;

  const peekUntil = useRef(0);
  const aloudRef = useRef<AloudRun | null>(null);
  const phraseCache = useRef(new Map<number, Phrase[]>());
  const [view, setView] = useState<View>(() => ({ snap: player.snapshot(), aloud: null, leaving: false, peek: false }));
  const [panel, setPanel] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [out, setOut] = useState<Dir | null>(null);
  const [sink, setSink] = useState(false);
  const [rise, setRise] = useState(true);
  const [fade, setFade] = useState<'out' | 'in' | null>(null);
  const [lit, setLit] = useState(-1);
  const [tip, setTip] = useState<{ text: string; note: string; x: number; y: number } | null>(null);
  const holdsRef = useRef({ panel: false, confirm: false, sink: false, fade: false });
  holdsRef.current = { panel, confirm, sink, fade: fade === 'out' };
  const busy = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sentenceRef = useRef<HTMLParagraphElement>(null);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const pendingIn = useRef<string | null>(null);
  const shownIn = useRef({ count: -1, cls: 'rise' });
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | undefined; fired: boolean } | null>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => player.updateSettings(settings), [player, settings]);
  useEffect(
    () => aloudRef.current?.setOptions({ inOrder: settings.inOrder, headStart: settings.aloudHeadStart }),
    [settings],
  );
  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setRise(false)));
    return () => hush();
  }, []);

  const snapNow = (): View => {
    const snap = player.snapshot();
    const aloud = aloudRef.current?.snapshot() ?? null;
    const leaving = !aloud && snap.phase === 'sentence' && !snap.paused && !snap.checking && snap.remainingMs < LEAVE_MS;
    return { snap, aloud, leaving, peek: performance.now() < peekUntil.current };
  };

  // The clock: runs only while the page is visible, so locking the phone pauses where it left off.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(1000, Math.max(0, now - last));
      last = now;
      const h = holdsRef.current;
      if (!h.panel && !h.confirm && !h.sink && !h.fade && !busy.current && !drag.current?.dragging) {
        if (aloudRef.current) aloudRef.current.advance(dt);
        else player.advance(dt);
      }
      const v = snapNow();
      setView((o) =>
        o.snap.version === v.snap.version &&
        o.aloud?.version === v.aloud?.version &&
        o.leaving === v.leaving &&
        o.peek === v.peek
          ? o
          : v,
      );
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        hush();
      } else start();
    };
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

  // Show the result of a tap right away, without waiting for the next frame.
  const sync = () => setView(snapNow());

  const { snap, aloud, leaving, peek } = view;
  const set = sets[snap.setIndex];
  const aloudOn = !!aloud;
  const idle = aloud ? aloud.idle : snap.phase === 'idle';
  const playing = aloud ? aloud.phase !== 'halted' : !snap.paused;
  const intro = snap.phase === 'title' && !aloudOn;
  const titleShown = intro || !snap.engaged || peek || panel;
  const shownSentence = aloud ? (aloud.checking ?? aloud.sentence) : snap.sentence;
  const sentence = shownSentence >= 0 ? set.sentences[shownSentence] : null;
  const checking = aloud ? aloud.checking !== null : snap.checking;
  const a = sentence ? lib.analyse(set, sentence, known) : null;
  const sayReady = lib.cover(snap.setIndex, known) >= settings.aloudAt / 100;

  // Each sentence shown: its words count as met, and it is remembered as where you were in this set.
  useEffect(() => {
    if (snap.sentence < 0) return;
    const s = sets[snap.setIndex].sentences[snap.sentence];
    cb.current.onMet(sentenceIds(sets[snap.setIndex], s));
    cb.current.onVisit(snap.setIndex, snap.sentence);
  }, [snap.shownCount, snap.setIndex, snap.sentence, sets]);

  // Listening: each new sentence is spoken, and each shape lights as its word is said.
  const say = (rate?: number) => {
    if (shownSentence < 0) return;
    speak(set.sentences[shownSentence].text, { rate, onWord: (k) => setLit(k) });
  };
  const sayRef = useRef(say);
  sayRef.current = say;
  useEffect(() => {
    setLit(-1);
    if (!sound || aloudOn || snap.phase !== 'sentence' || snap.paused || snap.checking) return;
    sayRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.shownCount]);

  // Which way the sentence now showing came in.
  if (snap.shownCount !== shownIn.current.count) {
    shownIn.current = { count: snap.shownCount, cls: pendingIn.current ?? 'rise' };
    pendingIn.current = null;
  }

  const peekTitle = () => {
    peekUntil.current = performance.now() + TITLE_PEEK_MS;
  };

  /** Next or back: the new sentence comes in from the right for next, from the left for back. */
  const change = (dir: Dir) => {
    pendingIn.current = dir === 'next' ? 'from-right' : 'from-left';
    hush();
    if (dir === 'next') player.next();
    else player.prev();
    sync();
  };

  /** A button or arrow key: the old sentence slides out first, the opposite way from where the new one comes. */
  const press = (dir: Dir) => {
    const al = aloudRef.current;
    if (al) {
      if (dir === 'next') al.next();
      else al.back();
      sync();
      return;
    }
    if (busy.current || player.phase !== 'sentence') return;
    if (dir === 'back' && !player.canGoBack) {
      player.touch();
      sync();
      return;
    }
    busy.current = true;
    setOut(dir);
    setTimeout(() => {
      busy.current = false;
      setOut(null);
      if (player.phase === 'sentence') change(dir);
    }, SLIDE_OUT_MS);
  };

  const togglePause = () => {
    const al = aloudRef.current;
    if (al) {
      al.touch();
      if (al.phase === 'halted') al.resume();
      else al.halt();
      sync();
      return;
    }
    player.togglePause();
    if (player.paused) hush();
    else if (sound && player.snapshot().remainingMs > 800) say();
    sync();
  };

  // Check: in reading, the words to work out turn yellow and other new words show their meaning; in listening,
  // it's Sound. Tapping Check again closes it.
  const check = () => {
    const al = aloudRef.current;
    if (al) {
      al.check();
      sync();
      return;
    }
    if (player.checking) player.closeCheck();
    else {
      hush();
      player.openCheck(sound ? SOUND_CHECK_MS : CHECK_MS);
    }
    setTip(null);
    document.querySelectorAll('.ch.lp').forEach((x) => x.classList.remove('lp'));
    sync();
  };

  // Sound switches the whole app between reading and listening: the words dissolve, then come back in the other form.
  const toggleSound = () => {
    if (fade) return;
    player.touch();
    if (player.checking) player.closeCheck();
    hush();
    const turningOn = !cb.current.settings.sound;
    const n = sentence?.words.length ?? 0;
    setFade('out');
    setTimeout(() => {
      onSetting('sound', turningOn);
      setFade('in');
      if (player.sentence >= 0)
        player.engage(stayMs(set.sentences[player.sentence].text, { pace: cb.current.settings.pace, sound: turningOn }));
      setTimeout(() => {
        setFade(null);
        if (turningOn && !player.paused && player.phase === 'sentence' && !aloudRef.current) sayRef.current();
      }, n * 40 + 400);
    }, n * 40 + 260);
  };

  const stopAloud = () => {
    if (!aloudRef.current) return;
    aloudRef.current = null;
    phraseCache.current.clear();
    hush();
    player.touch();
    player.engage(ENGAGE_MS);
    sync();
  };

  const speakerTap = () => {
    stopAloud();
    toggleSound();
  };

  // Reading aloud: sound turns off first, since you are the voice. Tapping the label again stops it.
  const toggleAloud = () => {
    if (aloudRef.current) return stopAloud();
    hush();
    if (player.checking) player.closeCheck();
    if (cb.current.settings.sound) onSetting('sound', false);
    player.touch();
    const s = cb.current.settings;
    const setIndex = player.setIndex;
    const st = sets[setIndex];
    const start = Math.max(0, player.sentence);
    aloudRef.current = new AloudRun(
      st.sentences.length,
      { inOrder: s.inOrder, headStart: s.aloudHeadStart },
      start,
      (i) => {
        const ph = phrases(st.sentences[i], cb.current.settings.pace);
        phraseCache.current.set(i, ph);
        return ph.map((p) => p.ms);
      },
      (i) => stayMs(st.sentences[i].text, { pace: cb.current.settings.pace }),
      (i) => {
        cb.current.onMet(sentenceIds(st, st.sentences[i]));
        cb.current.onVisit(setIndex, i);
      },
    );
    sync();
  };

  const ask = () => {
    if (aloudRef.current && aloudRef.current.phase !== 'halted') aloudRef.current.halt();
    hush();
    setConfirm(true);
  };
  const stay = () => {
    setConfirm(false);
    const al = aloudRef.current;
    if (al && !al.idle) al.resume();
    sync();
  };

  const resume = () => {
    const al = aloudRef.current;
    if (al) al.resume();
    else {
      player.resume();
      if (sound && player.snapshot().remainingMs > 800) say();
    }
    sync();
  };

  const toFeed = () => {
    if (sink) return;
    hush();
    setSink(true);
    setTimeout(() => cb.current.onExit(player.setIndex, Math.max(0, player.sentence)), SINK_MS);
  };

  // Keys (mainly for computers): arrows change sentences, Space is Check, P pauses, S is sound, F the feed, Escape home.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (panel || confirm) return;
    if (idle) {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        resume();
      }
      return;
    }
    const onButton = !!(e.target as HTMLElement | null)?.closest?.('button');
    if (e.key === 'Escape') ask();
    else if (e.key === 'ArrowRight') press('next');
    else if (e.key === 'ArrowLeft') press('back');
    else if (e.key === ' ' && !onButton) check();
    else if (e.key === 'p' || e.key === 'P') togglePause();
    else if (e.key === 's' || e.key === 'S') speakerTap();
    else if (e.key === 'f' || e.key === 'F') toFeed();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A held word in Check shows its meaning for 3 seconds (as in Flow 2.2).
  const showTip = (el: HTMLElement) => {
    if (!sentence || !stageRef.current) return;
    const w = sentence.words[Number(el.dataset.i)];
    if (!w) return;
    const st = stageRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // As in Flow 2.2: the word and its meaning, then its likely grouping (with the phrase's meaning) or its phrase.
    const p = el.dataset.p;
    const chunk = el.closest<HTMLElement>('.ch');
    const inChunk = chunk ? [...chunk.querySelectorAll<HTMLElement>('.w')] : [];
    const multi = inChunk.length > 1;
    const note = multi
      ? `likely grouping: ${inChunk.map((x) => x.textContent).join(' ')}${p ? ` = ${p}` : ''}`
      : p
        ? `in this phrase: ${p}`
        : '';
    const clearLine = () => document.querySelectorAll('.ch.lp').forEach((x) => x.classList.remove('lp'));
    clearLine();
    if (multi) chunk!.classList.add('lp');
    const half = Math.min(130, st.width * 0.4);
    setTip({
      text: `${w.word.toLocaleLowerCase('es')} — ${w.meaning.trim() || 'no meaning saved'}`,
      note,
      x: Math.max(half, Math.min(st.width - half, r.left - st.left + r.width / 2)),
      y: r.top - st.top - 6,
    });
    clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => {
      setTip(null);
      clearLine();
    }, TIP_MS);
    if (aloudRef.current) aloudRef.current.extendCheck();
    else player.extendCheck(TIP_MS, 5000);
  };

  // The swipe at the top of a phone screen: the sentence follows the finger.
  const onPointerDown = (e: PointerEvent) => {
    if (busy.current || !e.isPrimary || e.button > 0) return;
    swallowClick.current = false;
    const t = e.target as HTMLElement;
    const word = t.closest<HTMLElement>('.w');
    if (word && checking && !t.closest('button')) {
      if (hold.current) clearTimeout(hold.current.timer);
      const h: { timer: ReturnType<typeof setTimeout> | undefined; fired: boolean } = { fired: false, timer: undefined };
      h.timer = setTimeout(() => {
        h.fired = true;
        showTip(word);
      }, HOLD_MS);
      hold.current = h;
    }
    if (computer) {
      drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, inArea: false, dragging: false, dx: 0, id: e.pointerId };
      return;
    }
    const card = cardRef.current?.getBoundingClientRect();
    // A swipe may start anywhere up there, even on a button (a press that doesn't move is still a press).
    const inArea = !!card && e.clientY < card.top + card.height * SWIPE_AREA;
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, inArea, dragging: false, dx: 0, id: e.pointerId };
  };

  const endHold = () => {
    if (hold.current && !hold.current.fired) clearTimeout(hold.current.timer);
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.dragging && Math.hypot(dx, dy) > 10) {
      swallowClick.current = true; // a drag is never a tap
      endHold();
      if (d.inArea && (player.phase === 'sentence' || aloudRef.current) && Math.abs(dx) > Math.abs(dy)) {
        d.dragging = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* not supported */
        }
      }
    }
    if (!d.dragging) return;
    d.dx = dx;
    if (sentenceRef.current && !aloudRef.current) {
      const m = dx > 0 && !player.canGoBack ? dx * 0.2 : dx * 0.75;
      const el = sentenceRef.current;
      el.style.transition = 'none';
      el.style.animation = 'none';
      el.style.transform = `translateX(${m}px)`;
      el.style.opacity = String(Math.max(0.15, 1 - Math.abs(m) / 210));
    }
  };

  const onPointerEnd = (e: PointerEvent) => {
    endHold();
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.dragging) return;
    const speed = Math.abs(d.dx) / Math.max(1, e.timeStamp - d.t);
    const far = Math.abs(d.dx) > SWIPE_DISTANCE || (Math.abs(d.dx) > SWIPE_FLICK.distance && speed > SWIPE_FLICK.speed);
    if (aloudRef.current) {
      if (e.type === 'pointerup' && far) press(d.dx < 0 ? 'next' : 'back');
      return;
    }
    const el = sentenceRef.current;
    const go = e.type === 'pointerup' && far && (d.dx < 0 || player.canGoBack);
    player.touch();
    if (!el) return;
    el.style.transition = 'transform .17s ease-out, opacity .17s';
    if (!go) {
      el.style.transform = '';
      el.style.opacity = '';
      sync();
      return;
    }
    busy.current = true;
    el.style.transform = `translateX(${d.dx < 0 ? -170 : 170}px)`;
    el.style.opacity = '0';
    setTimeout(() => {
      busy.current = false;
      if (player.phase === 'sentence') change(d.dx < 0 ? 'next' : 'back');
    }, FLY_OFF_MS);
  };

  // Taps: on the card = interacting (and the title peeks back); beside the buttons = nothing; elsewhere = the feed.
  const onStageClickCapture = (e: MouseEvent) => {
    // A drag is never a tap or a button press.
    if (swallowClick.current) {
      swallowClick.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const onStageClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('.ctl') || t.closest('button')) return;
    if (!t.closest('.card')) return toFeed();
    aloudRef.current?.touch();
    player.touch();
    player.engage(ENGAGE_MS);
    peekTitle();
    if (hold.current?.fired) {
      hold.current = null;
      sync();
      return;
    }
    const word = t.closest<HTMLElement>('.w');
    // Tap a word: known / not known, everywhere it appears. Reading aloud shows known words but can't change them.
    if (word && sentence && !aloudRef.current) {
      const w = sentence.words[Number(word.dataset.i)];
      if (w) onToggleKnown(set.language, w.lemma);
    }
    sync();
  };

  // Listening's Sound: the small speaker under a shape plays that word slowly.
  const onSentenceClick = (e: MouseEvent) => {
    const nt = (e.target as HTMLElement).closest<HTMLElement>('.nt');
    if (!nt || !sentence) return;
    e.stopPropagation();
    player.touch();
    player.extendCheck(5000);
    speak(sentence.words[Number(nt.dataset.i)].word, { rate: 0.7 });
    sync();
  };

  const replay = (rate?: number) => {
    player.touch();
    player.extendCheck(6000);
    say(rate);
    sync();
  };

  const mode: TextMode = checking ? (sound && !aloudOn ? 'sound' : 'check') : sound ? 'shapes' : 'text';
  const level = a?.lv ?? 1;
  const soundCheck = mode === 'sound';
  const hint = soundCheck
    ? 'Catch the yellow word by ear · tap the speaker under any shape to hear that word'
    : !playing && !aloudOn && snap.phase === 'sentence'
      ? 'Paused'
      : '';
  const runPhrases = aloud ? phraseCache.current.get(aloud.sentence) : undefined;
  const echoPhrases = aloud?.echo ? phraseCache.current.get(aloud.echo.sentence) : undefined;
  const phrase = aloud && aloud.phrase >= 0 ? runPhrases?.[aloud.phrase] : undefined;

  return (
    <div
      className={`flow ${computer ? 'computer' : 'phone'} ${aloudOn ? 'aloud' : ''} ${aloudOn && checking ? 'achk' : ''}`}
      data-testid="card-view"
      data-phase={snap.phase}
      data-engaged={snap.engaged}
      data-paused={!playing}
      data-set={set.id}
      data-sentence={shownSentence}
      data-checking={checking}
      data-sound={sound}
      data-aloud={aloud ? aloud.phase : 'off'}
    >
      <button className="home" aria-label="Back to the start screen" onClick={ask}>
        ⌂
      </button>
      <div className="titlezone" onMouseEnter={peekTitle}>
        <button
          className={`tt ${intro ? 'intro' : 'small'} ${titleShown ? 'shown' : 'gone'}`}
          data-testid="set-title"
          aria-label={`About this set: ${set.title}`}
          onClick={(e) => {
            e.stopPropagation();
            player.touch();
            setPanel(true);
            sync();
          }}
        >
          {set.title}
        </button>
      </div>

      <div
        className={`stage ${sink ? 'sink' : ''} ${rise ? 'rise' : ''}`}
        data-testid="outside"
        ref={stageRef}
        onClickCapture={onStageClickCapture}
        onClick={onStageClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={(e) => {
          if (!drag.current?.dragging) onPointerEnd(e);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="set">
          <div className={`card d${level} ${checking ? 'on' : ''} ${soundCheck ? 'snd' : ''}`} data-testid="card" ref={cardRef}>
            <div className="top">
              {sayReady || aloudOn ? (
                <button
                  className="dbtn"
                  data-testid="depth"
                  data-level={level}
                  aria-pressed={aloudOn}
                  aria-label={aloudOn ? 'Stop reading aloud' : 'Read this set aloud'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleAloud();
                  }}
                >
                  <Bars level={level} />
                  {DEPTH_NAMES[level]}
                  <span className="sg" data-testid="say-mark">
                    {SAY}
                  </span>
                </button>
              ) : (
                <span className="depth" data-testid="depth" data-level={level}>
                  <Bars level={level} />
                  {DEPTH_NAMES[level]}
                </span>
              )}
              <button
                className="spk"
                aria-pressed={sound}
                aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
                onClick={(e) => {
                  e.stopPropagation();
                  speakerTap();
                }}
              >
                {sound ? SPK_ON : SPK_OFF}
              </button>
            </div>
            <div className="mid">
              <div>
                {sentence && (
                  <p
                    key={`${snap.shownCount}-${aloud?.checking ?? ''}`}
                    ref={sentenceRef}
                    className={`s ${shownIn.current.cls} ${leaving ? 'leaving' : ''} ${out ? `out-${out}` : ''}`}
                    data-testid="sentence"
                    lang={set.language}
                    onClick={onSentenceClick}
                  >
                    <SentenceText
                      set={set}
                      sentence={sentence}
                      known={known}
                      lib={lib}
                      mode={mode}
                      lit={lit}
                      locked={aloudOn}
                      fade={fade}
                    />
                  </p>
                )}
                {soundCheck && (
                  <div className="sndb">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        replay();
                      }}
                    >
                      ▶ Whole sentence
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        replay(0.65);
                      }}
                    >
                      ▶ Slowly
                    </button>
                  </div>
                )}
                <div className="hint">{hint}</div>
              </div>
              {aloud && !checking && (
                <div className="al" aria-hidden="true" data-testid="aloud">
                  {aloud.phase === 'count' && (
                    <div className="cnt go" data-testid="beats">
                      <i />
                      <i />
                      <i />
                    </div>
                  )}
                  <div className={`ser ${aloud.phraseOut ? 'out' : ''} ${aloud.low ? 'low' : ''}`} data-testid="phrase">
                    {phrase && (
                      <span className="u" key={`${aloud.sentence}-${aloud.phrase}`}>
                        {phrase.words.map((w, k) => (
                          <span key={k}>
                            <span className={known.has(idOf(set, set.sentences[aloud.sentence].words[w.i].lemma)) ? 'k' : ''}>
                              {w.text}
                            </span>
                            {k < phrase.words.length - 1 ? w.tail : w.tail.trim()}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>
                  {aloud.echo && echoPhrases && (
                    <div
                      className={`echo ${aloud.echo.on ? 'on' : ''} ${aloud.echo.leaving ? 'leaving' : ''} ${aloud.echo.up ? 'up' : ''}`}
                      data-testid="echo"
                      data-sentence={aloud.echo.sentence}
                      data-up={aloud.echo.up}
                      data-on={aloud.echo.on}
                    >
                      {echoPhrases.map((p, k) => (
                        <span className="eg" key={k}>
                          {p.words.map((w, j) => (
                            <i key={j} style={{ width: w.text.length * 6 + 10 }} />
                          ))}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="foot">
              <button
                className="chk"
                aria-pressed={checking}
                disabled={aloudOn && !aloud?.canCheck}
                onClick={(e) => {
                  e.stopPropagation();
                  check();
                }}
              >
                {sound && !aloudOn ? 'Sound' : 'Check'}
              </button>
              {aloudOn && checking && (
                <button
                  className="ahear"
                  onClick={(e) => {
                    e.stopPropagation();
                    aloudRef.current?.extendCheck();
                    if (sentence) speak(sentence.text, { rate: 0.85 });
                  }}
                >
                  ▶ Hear it
                </button>
              )}
            </div>
          </div>
          {showButtons && (
            <div
              className={`ctl ${snap.phase === 'sentence' || aloudOn ? '' : 'dim'}`}
              role="group"
              aria-label="Sentence controls"
              data-testid="controls"
            >
              <button aria-label="Previous sentence" onClick={() => press('back')}>
                ←
              </button>
              <button className="pp" aria-pressed={!playing} onClick={togglePause}>
                {playing ? 'Pause' : 'Play'}
              </button>
              <button aria-label="Another sentence" onClick={() => press('next')}>
                →
              </button>
            </div>
          )}
        </div>
        {tip && (
          <div className="tip" role="status" style={{ left: tip.x, top: tip.y }} data-testid="tip">
            {tip.text}
            {tip.note && <small data-testid="tip-note">{tip.note}</small>}
          </div>
        )}
      </div>

      {panel && (
        <div className="sheet" onClick={() => setPanel(false)}>
          <div className="sbox about" role="dialog" aria-label="About this set" onClick={(e) => e.stopPropagation()}>
            <div className="stop">
              <h2 lang={set.language}>{set.title}</h2>
              <button className="icon" aria-label="Close" onClick={() => setPanel(false)}>
                ×
              </button>
            </div>
            <p className="desc" lang={set.language} data-testid="set-description">
              {set.description}
            </p>
            <p className="facts" lang={set.language} data-testid="set-facts">
              {LANGUAGE_NAMES[set.language] ?? set.language} · {set.sentences.length} frases
            </p>
          </div>
        </div>
      )}

      {idle && !confirm && (
        <div
          className="veil"
          data-testid="idle"
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest('button')) resume();
          }}
        >
          <div className="vbox">
            <p className="big">Paused</p>
            <p>Tap anywhere to continue</p>
            <button onClick={ask}>Start screen</button>
          </div>
        </div>
      )}

      {confirm && (
        <div className="veil" data-testid="confirm">
          <div className="vbox" role="dialog" aria-label="Back to the start screen?">
            <p className="big">Back to the start screen?</p>
            <p>The set you're on will be waiting there.</p>
            <div className="row">
              <button onClick={stay}>Stay</button>
              <button
                className="pri"
                onClick={() => {
                  hush();
                  props.onHome(player.setIndex);
                }}
              >
                Go
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
