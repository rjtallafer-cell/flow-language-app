import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { FlowSet } from './content';
import type { Settings } from './db';
import { Player, type Snapshot } from './engine/player';
import { LEAVE_MS, TITLE_PEEK_MS } from './engine/timing';

const LANGUAGE_NAMES: Record<string, string> = { es: 'Español' };

interface Props {
  sets: FlowSet[];
  startSet: number;
  settings: Settings;
  onExit: () => void;
}

interface View {
  snap: Snapshot;
  leaving: boolean;
  peek: boolean;
}

// The card view: a plain screen showing one set. The title plays first, then shrinks to the top;
// once you're staying on the set it fades, and comes back on tap or hover.
export function CardView({ sets, startSet, settings, onExit }: Props) {
  const playerRef = useRef<Player | null>(null);
  if (!playerRef.current) playerRef.current = new Player(sets, settings, startSet);
  const player = playerRef.current;

  const peekUntil = useRef(0);
  const [view, setView] = useState<View>(() => ({ snap: player.snapshot(), leaving: false, peek: false }));
  const [panel, setPanel] = useState(false);
  const panelRef = useRef(false);
  panelRef.current = panel;

  useEffect(() => player.updateSettings(settings), [player, settings]);

  // The clock: runs only while the page is visible, so locking the phone pauses where it left off.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(1000, Math.max(0, now - last));
      last = now;
      if (!panelRef.current) player.advance(dt);
      const snap = player.snapshot();
      const leaving = snap.phase === 'sentence' && snap.remainingMs < LEAVE_MS;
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
    const leaving = snap.phase === 'sentence' && snap.remainingMs < LEAVE_MS;
    setView({ snap, leaving, peek: performance.now() < peekUntil.current });
  };

  const { snap, leaving, peek } = view;
  const set = sets[snap.setIndex];
  const idle = snap.phase === 'idle';
  const intro = snap.phase === 'title';
  const titleShown = intro || !snap.engaged || peek || panel;

  const peekTitle = () => {
    peekUntil.current = performance.now() + TITLE_PEEK_MS;
  };

  const onSetTap = (e: MouseEvent) => {
    e.stopPropagation();
    player.touch();
    peekTitle();
    sync();
  };

  return (
    <div
      className="flow"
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

      <div className="stage" data-testid="outside" onClick={onExit}>
        <div className="set" data-testid="set" onClick={onSetTap}>
          <div className="mid">
            {snap.sentence >= 0 && (
              <p
                key={snap.shownCount}
                className={`s ${leaving ? 'leaving' : ''}`}
                data-testid="sentence"
              >
                {set.sentences[snap.sentence].text}
              </p>
            )}
          </div>
          <div className="ctl">
            <button
              aria-label="Previous sentence"
              onClick={(e) => {
                e.stopPropagation();
                player.prev();
                sync();
              }}
            >
              ←
            </button>
            <button
              aria-label="Another sentence"
              onClick={(e) => {
                e.stopPropagation();
                player.next();
                sync();
              }}
            >
              →
            </button>
          </div>
        </div>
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

      {idle && (
        <div className="veil" data-testid="idle" onClick={() => {
            player.resume();
            sync();
          }}>
          <div className="vbox">
            <p className="big">Paused</p>
            <p>Tap anywhere to continue</p>
          </div>
        </div>
      )}
    </div>
  );
}
