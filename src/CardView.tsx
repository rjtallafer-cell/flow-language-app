import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { FlowSet, Sentence } from './content';
import { knownId } from './db';
import type { Settings } from './db';
import { useIsComputer } from './device';
import { Player, type Snapshot } from './engine/player';
import { LEAVE_MS, TITLE_PEEK_MS } from './engine/timing';

const LANGUAGE_NAMES: Record<string, string> = { es: 'Español' };

// Look-and-feel values from the changing-sentences sample (not plan decisions).
const SWIPE_AREA = 0.2; // swiping works above the card and on its top fifth
const SWIPE_DISTANCE = 55; // px a slow swipe must travel to change the sentence
const SWIPE_FLICK = { distance: 22, speed: 0.35 }; // or a short, quick flick (px, px per ms)
const SLIDE_OUT_MS = 220; // a button press: the old sentence slides out before the new one comes in
const FLY_OFF_MS = 170; // a swipe: the sentence flies off the way it was pushed
const HOLD_MS = 450; // holding a word this long shows its meaning

/** The sentence split into plain text and its words, each word with its place in the word list. */
function splitWords(s: Sentence): (string | { text: string; i: number })[] {
  const out: (string | { text: string; i: number })[] = [];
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

interface Props {
  sets: FlowSet[];
  startSet: number;
  settings: Settings;
  known: Set<string>;
  onToggleKnown: (language: string, lemma: string) => void;
  onExit: () => void;
}

interface View {
  snap: Snapshot;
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
export function CardView({ sets, startSet, settings, known, onToggleKnown, onExit }: Props) {
  const playerRef = useRef<Player | null>(null);
  if (!playerRef.current) playerRef.current = new Player(sets, settings, startSet);
  const player = playerRef.current;
  const computer = useIsComputer();
  const showButtons = computer || settings.phoneControls === 'buttons';

  const peekUntil = useRef(0);
  const [view, setView] = useState<View>(() => ({ snap: player.snapshot(), leaving: false, peek: false }));
  const [panel, setPanel] = useState(false);
  const [out, setOut] = useState<Dir | null>(null);
  const panelRef = useRef(false);
  panelRef.current = panel;
  const busy = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const sentenceRef = useRef<HTMLParagraphElement>(null);
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const pendingIn = useRef<string | null>(null);
  const shownIn = useRef({ count: -1, cls: 'rise' });
  // Long-press a word for its meaning; letting go hides it. Nothing moves on while it shows.
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const tipRef = useRef(false);
  tipRef.current = !!tip;
  const holdTimer = useRef(0);
  const flowRef = useRef<HTMLDivElement>(null);

  useEffect(() => player.updateSettings(settings), [player, settings]);

  // The clock: runs only while the page is visible, so locking the phone pauses where it left off.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(1000, Math.max(0, now - last));
      last = now;
      if (!panelRef.current && !busy.current && !tipRef.current && !drag.current?.dragging) player.advance(dt);
      const snap = player.snapshot();
      const leaving = snap.phase === 'sentence' && !snap.paused && snap.remainingMs < LEAVE_MS;
      const peek = performance.now() < peekUntil.current;
      setView((v) =>
        v.snap.version === snap.version && v.leaving === leaving && v.peek === peek ? v : { snap, leaving, peek },
      );
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVis = () => (document.hidden ? cancelAnimationFrame(raf) : start());
    document.addEventListener('visibilitychange', onVis);
    start();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [player]);

  // Show the result of a tap right away, without waiting for the next frame.
  const sync = () => {
    const snap = player.snapshot();
    const leaving = snap.phase === 'sentence' && !snap.paused && snap.remainingMs < LEAVE_MS;
    setView({ snap, leaving, peek: performance.now() < peekUntil.current });
  };

  /** Next or back: the new sentence comes in from the right for next, from the left for back. */
  const change = (dir: Dir) => {
    pendingIn.current = dir === 'next' ? 'from-right' : 'from-left';
    if (dir === 'next') player.next();
    else player.prev();
    sync();
  };

  /** A button or arrow key: the old sentence slides out first, the opposite way from where the new one comes. */
  const press = (dir: Dir) => {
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

  // Left and right arrow keys work too (mainly for computers).
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') pressRef.current('next');
      else if (e.key === 'ArrowLeft') pressRef.current('back');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The swipe at the top of a phone screen: the sentence follows the finger.
  const onPointerDown = (e: PointerEvent) => {
    if (busy.current || !e.isPrimary || e.button > 0) return;
    swallowClick.current = false;
    const word = (e.target as HTMLElement).closest<HTMLElement>('.w');
    clearTimeout(holdTimer.current);
    if (word) {
      holdTimer.current = window.setTimeout(() => {
        swallowClick.current = true; // a long press is not a tap
        player.touch();
        const w = sets[player.setIndex].sentences[player.sentence]?.words[Number(word.dataset.i)];
        const r = word.getBoundingClientRect();
        const f = flowRef.current!.getBoundingClientRect();
        const half = Math.min(130, f.width * 0.4);
        const x = Math.max(half, Math.min(f.width - half, r.left + r.width / 2 - f.left));
        if (w) setTip({ text: `${w.word}: ${w.meaning}`, x, y: r.top - f.top - 6 });
      }, HOLD_MS);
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

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.dragging && Math.hypot(dx, dy) > 10 && !tipRef.current) {
      clearTimeout(holdTimer.current);
      swallowClick.current = true; // a drag is never a tap
      if (d.inArea && player.phase === 'sentence' && Math.abs(dx) > Math.abs(dy)) {
        d.dragging = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* not supported */
        }
      }
    }
    if (d.dragging && sentenceRef.current) {
      d.dx = dx;
      const m = dx > 0 && !player.canGoBack ? dx * 0.2 : dx * 0.75;
      const el = sentenceRef.current;
      el.style.transition = 'none';
      el.style.animation = 'none';
      el.style.transform = `translateX(${m}px)`;
      el.style.opacity = String(Math.max(0.15, 1 - Math.abs(m) / 210));
    }
  };

  const onPointerEnd = (e: PointerEvent) => {
    clearTimeout(holdTimer.current);
    if (tipRef.current) {
      setTip(null);
      sync();
    }
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.dragging) return;
    const el = sentenceRef.current;
    const speed = Math.abs(d.dx) / Math.max(1, e.timeStamp - d.t);
    const far = Math.abs(d.dx) > SWIPE_DISTANCE || (Math.abs(d.dx) > SWIPE_FLICK.distance && speed > SWIPE_FLICK.speed);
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

  const { snap, leaving, peek } = view;
  const set = sets[snap.setIndex];
  const idle = snap.phase === 'idle';
  const intro = snap.phase === 'title';
  const titleShown = intro || !snap.engaged || peek || panel;

  // Which way the sentence now showing came in.
  if (snap.shownCount !== shownIn.current.count) {
    shownIn.current = { count: snap.shownCount, cls: pendingIn.current ?? 'rise' };
    pendingIn.current = null;
  }

  const peekTitle = () => {
    peekUntil.current = performance.now() + TITLE_PEEK_MS;
  };

  // Taps: on the card = interacting (and the title peeks back); beside the buttons = nothing; elsewhere = leave the set.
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
    if (t.closest('.ctl')) return;
    const word = t.closest<HTMLElement>('.w');
    if (word && player.sentence >= 0) {
      // Tap a word: known / not known, everywhere it appears.
      const w = sets[player.setIndex].sentences[player.sentence].words[Number(word.dataset.i)];
      if (w) onToggleKnown(sets[player.setIndex].language, w.lemma);
    }
    if (t.closest('.card')) {
      player.touch();
      peekTitle();
      sync();
      return;
    }
    onExit();
  };

  return (
    <div
      ref={flowRef}
      className={`flow ${computer ? 'computer' : 'phone'}`}
      data-testid="card-view"
      data-phase={snap.phase}
      data-engaged={snap.engaged}
      data-set={set.id}
    >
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
        className="stage"
        data-testid="outside"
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
          <div className="card" data-testid="card" ref={cardRef}>
            {snap.sentence >= 0 && (
              <p
                key={snap.shownCount}
                ref={sentenceRef}
                className={`s ${shownIn.current.cls} ${leaving ? 'leaving' : ''} ${out ? `out-${out}` : ''}`}
                data-testid="sentence"
              >
                {splitWords(set.sentences[snap.sentence]).map((part, k) =>
                  typeof part === 'string' ? (
                    part
                  ) : (
                    <span
                      key={k}
                      className={`w ${known.has(knownId(set.language, set.sentences[snap.sentence].words[part.i].lemma)) ? 'k' : ''}`}
                      data-i={part.i}
                      data-testid="word"
                    >
                      {part.text}
                    </span>
                  ),
                )}
              </p>
            )}
          </div>
          {showButtons && (
            <div
              className={`ctl ${snap.phase === 'sentence' ? '' : 'dim'}`}
              role="group"
              aria-label="Sentence controls"
              data-testid="controls"
            >
              <button aria-label="Previous sentence" onClick={() => press('back')}>
                ←
              </button>
              <button
                className="pp"
                aria-pressed={snap.paused}
                onClick={() => {
                  player.togglePause();
                  sync();
                }}
              >
                {snap.paused ? 'Play' : 'Pause'}
              </button>
              <button aria-label="Another sentence" onClick={() => press('next')}>
                →
              </button>
            </div>
          )}
        </div>
      </div>

      {tip && (
        <div className="tip" role="status" data-testid="meaning" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </div>
      )}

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

      {idle && (
        <div
          className="veil"
          data-testid="idle"
          onClick={() => {
            player.resume();
            sync();
          }}
        >
          <div className="vbox">
            <p className="big">Paused</p>
            <p>Tap anywhere to continue</p>
          </div>
        </div>
      )}
    </div>
  );
}
