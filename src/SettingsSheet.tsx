import { useState, type MouseEvent } from 'react';
import type { FlowSet } from './content';
import type { Settings } from './db';
import { useIsComputer } from './device';
import { PACE_MAX, PACE_MIN, PACE_STEP } from './engine/timing';
import { STARTER, idOf, splitWords, type Library } from './words';

interface Props {
  settings: Settings;
  onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  onClose: () => void;
  sets: FlowSet[];
  lib: Library;
  known: Set<string>;
  met: Map<string, number>;
  /** The sentence you were last on, per set. */
  lastSentence: (k: number) => number;
  onAddCommon: () => void;
  onClearKnown: () => void;
  onOpen: (k: number, n: number) => void;
}

const DISCLAIMER =
  'These numbers aren’t certain evidence of progress in language learning, and they in no way determine what you’ve learned. They’re only here to help you find sets that suit the words you know. Real change shows when you understand or use Spanish outside the app.';

// Settings and stats (as in Flow 2.2): two tabs. Stats opens with its numbers blurred behind a disclaimer.
export function SettingsSheet(props: Props) {
  const { settings, onChange, onClose, known } = props;
  const computer = useIsComputer();
  const [tab, setTab] = useState<'set' | 'stats'>('set');
  const [ask, setAsk] = useState<{ q: string; yes: string; act: (() => void) | null } | null>(null);
  const language = props.sets[0]?.language ?? 'es';

  const addCommon = () => {
    const add = STARTER.filter((l) => !known.has(`${language}:${l}`)).length;
    setAsk(
      add
        ? { q: `Mark ${add} common words as known?`, yes: 'Add them', act: props.onAddCommon }
        : { q: 'All the common words are already marked known.', yes: 'OK', act: null },
    );
  };
  const clearAll = () =>
    setAsk({ q: `Clear all ${known.size} known words? This can't be undone.`, yes: 'Clear all', act: props.onClearKnown });

  return (
    <div className="sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sbox gbox" role="dialog" aria-label="Settings and stats">
        <div className="gtop">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'set'} onClick={() => setTab('set')}>
              Settings
            </button>
            <button role="tab" aria-selected={tab === 'stats'} onClick={() => setTab('stats')}>
              Stats
            </button>
          </div>
          <button className="icon" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        {tab === 'set' && (
          <div className="pset">
            <section className="grp">
              <h3>Sets</h3>
              <div className="line">
                <span>Sound</span>
                <span data-testid="sound-line">{settings.sound ? 'On' : 'Off'} · switch it on the card</span>
              </div>
              <p className="sub">How sets are picked</p>
              <div className="seg" role="radiogroup" aria-label="How sets are picked">
                {(
                  [
                    ['near', 'Nearby'],
                    ['rand', 'Random'],
                  ] as const
                ).map(([v, label]) => (
                  <button key={v} role="radio" aria-checked={settings.pick === v} onClick={() => onChange('pick', v)}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="note">
                Nearby favors sets that share words with the last one and sets you mostly know. Random gives every
                set the same chance.
              </p>
            </section>

            <section className="grp">
              <h3>Known words</h3>
              <p className="note" data-testid="known-count">
                {known.size} words marked known.
              </p>
              {ask ? (
                <div className="confirm" role="alertdialog" aria-label={ask.q}>
                  <p>{ask.q}</p>
                  <div className="btns">
                    {ask.act && <button onClick={() => setAsk(null)}>Cancel</button>}
                    <button
                      className="pri"
                      onClick={() => {
                        ask.act?.();
                        setAsk(null);
                      }}
                    >
                      {ask.yes}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="btns">
                  <button onClick={addCommon}>Add common words</button>
                  <button onClick={clearAll}>Clear all</button>
                </div>
              )}
            </section>

            <section className="grp">
              <h3>Reading</h3>
              <div className="line">
                <span>Language</span>
                <span>Spanish</span>
              </div>
              <div className="line">
                <span>Voice</span>
                <span>Your device's Spanish voice</span>
              </div>
              <div className="line">
                <label htmlFor="pace">Pace</label>
                <span className="pacev">
                  <input
                    type="range"
                    id="pace"
                    min={PACE_MIN}
                    max={PACE_MAX}
                    step={PACE_STEP}
                    value={settings.pace}
                    onChange={(e) => onChange('pace', Math.round(Number(e.target.value) * 10) / 10)}
                  />
                  <b data-testid="pace-value">{settings.pace.toFixed(1)}×</b>
                </span>
              </div>
              <p className="note">Higher pace means sentences stay a little less long, everywhere.</p>
              <label className="line">
                <span>In order</span>
                <input
                  type="checkbox"
                  className="cbx"
                  checked={settings.inOrder}
                  onChange={(e) => onChange('inOrder', e.target.checked)}
                />
              </label>
              <p className="note">Plays a set's sentences in their written order, then loops.</p>
            </section>

            {!computer && (
              <section className="grp">
                <h3>Changing sentences</h3>
                <div className="seg" role="radiogroup" aria-label="Changing sentences">
                  {(
                    [
                      ['buttons', 'Buttons'],
                      ['swipe', 'Swipe only'],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      role="radio"
                      aria-checked={settings.phoneControls === v}
                      onClick={() => onChange('phoneControls', v)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="note">
                  Buttons puts back, Pause and next above the card. Swipe only shows no buttons. Either way, swipe along
                  the top of the card to change the sentence.
                </p>
              </section>
            )}

            <section className="grp">
              <h3>Reading aloud</h3>
              <div className="line">
                <label htmlFor="aloudAt">Offer it once</label>
                <span className="pacev">
                  <input
                    type="range"
                    id="aloudAt"
                    min={60}
                    max={100}
                    step={5}
                    value={settings.aloudAt}
                    onChange={(e) => onChange('aloudAt', Number(e.target.value))}
                  />
                  <b data-testid="aloud-at-value">{settings.aloudAt}%</b>
                </span>
              </div>
              <p className="note">
                …of a set's words are marked known. Then a small say mark appears inside the card's depth label.
              </p>
              <label className="line">
                <span>Read aloud in order</span>
                <input
                  type="checkbox"
                  className="cbx"
                  checked={settings.aloudInOrder}
                  onChange={(e) => onChange('aloudInOrder', e.target.checked)}
                />
              </label>
              <label className="line">
                <span>Head start</span>
                <input
                  type="checkbox"
                  className="cbx"
                  checked={settings.aloudHeadStart}
                  onChange={(e) => onChange('aloudHeadStart', e.target.checked)}
                />
              </label>
              <p className="note">
                In order plays a set's sentences in their written order and loops. Head start moves the echo of what
                you just said up, and the next sentence starts right below it.
              </p>
            </section>

            <section className="grp">
              <h3>How it works</h3>
              <p className="note" data-testid="how-it-works">
                The speaker on the card turns sound on: the words dissolve into their listening shapes, sentences are
                spoken by your device's Spanish voice, and the whole app (card, feed and start screen) turns to
                listening; turn it off and everything is text again (S on a keyboard). The app opens the way you left
                it. On the start screen, scroll a little and the set behind Start comes alive; swipe up for more sets.
                On the card: tap a word to mark it known. Check shows the words to work out in yellow and the meanings
                of other new words (hold a word for its meaning). In listening, Check is Sound: the yellow shape is
                left to your ear, other new words show their meaning and spelling above, the small speaker under a
                shape plays it, and you can replay the whole sentence or slowly. Back, Pause and next change or hold
                the sentence; tap outside the card for more sets. Hover over or tap the top edge to see a set's title.
                Reading aloud: on a set where enough words are marked known, the depth label at the top of the card
                gets a small say mark. Tap the label and, after three soft beats, each sentence arrives a phrase at a
                time at speaking pace for you to read aloud, then leaves only a faint echo. Check shows the whole
                sentence, with Hear it. Tap the label again, or leave the card, to stop.
              </p>
            </section>
          </div>
        )}

        {tab === 'stats' && <Stats {...props} />}
      </div>
    </div>
  );
}

function Stats({ sets, lib, known, met, lastSentence, onOpen, onClose }: Props) {
  const [veiled, setVeiled] = useState(true);
  const [dialog, setDialog] = useState(false);
  const open = (k: number, n: number) => {
    onClose();
    onOpen(k, n);
  };

  const rows = sets
    .map((_, k) => {
      const all = lib.lemmasOf(k).size;
      const left = lib.left(k, known);
      return { k, pct: Math.round(((all - left) / all) * 100), left };
    })
    .sort((a, b) => b.pct - a.pct);
  const fresh = sets
    .map((_, k) => ({ k, left: lib.left(k, known) }))
    .filter((x) => x.left > 0)
    .sort((a, b) => a.left - b.left);
  const close = fresh.filter((x) => x.left <= 2);
  const ready = close.length ? close : fresh.slice(0, 2);

  // Familiar strangers: words you've met most that you haven't marked known, each where it appears.
  const used = new Set<string>();
  const strangers: { id: string; lemma: string; k: number; n: number; i: number }[] = [];
  const unknownIds = lib.byCommon([...lib.freq.keys()].filter((id) => !known.has(id)));
  unknownIds.sort((a, b) => (met.get(b) ?? 0) - (met.get(a) ?? 0));
  for (const id of unknownIds) {
    if (strangers.length >= 6) break;
    let found: { k: number; n: number; i: number } | null = null;
    sets.some((s, k) =>
      s.sentences.some((x, n) => {
        const i = x.words.findIndex((w) => idOf(s, w.lemma) === id);
        if (i >= 0) found = { k, n, i };
        return i >= 0;
      }),
    );
    if (!found) continue;
    const f = found as { k: number; n: number; i: number };
    const key = `${f.k}:${f.n}`;
    if (used.has(key)) continue;
    used.add(key);
    strangers.push({ id, lemma: id.slice(id.indexOf(':') + 1), ...f });
  }

  const onClick = (e: MouseEvent) => {
    if (veiled && (e.target as HTMLElement).closest('.bl')) {
      e.stopPropagation();
      setDialog(true);
    }
  };
  const bl = 'bl';

  return (
    <div className={`pstats ${veiled ? 'veiled' : ''}`} onClickCapture={onClick} data-testid="stats" data-veiled={veiled}>
      {veiled ? (
        <p className="vhint">The numbers are blurred. Tap one to see them.</p>
      ) : (
        <p className="vhint dline" data-testid="disclaimer-line">
          {DISCLAIMER}
        </p>
      )}
      {dialog && (
        <div className="ddlg" role="dialog" aria-label="About these numbers">
          <span>{DISCLAIMER}</span>
          <div className="btns">
            <button onClick={() => setDialog(false)}>Not now</button>
            <button
              className="pri"
              onClick={() => {
                setVeiled(false);
                setDialog(false);
              }}
            >
              I understand
            </button>
          </div>
        </div>
      )}
      <div className="stw">
        <h3>Ready to read</h3>
        <p className="note">
          {ready.length && ready[0].left <= 2 ? 'Sets where only a word or two are new to you.' : 'The sets closest to what you know.'}
        </p>
        {ready.length ? (
          ready.map((x) => (
            <button key={x.k} className="st" data-testid="ready-row" onClick={() => open(x.k, lastSentence(x.k))}>
              <span className="t">
                <b>{sets[x.k].title}</b>
                <span className={bl}>
                  {x.left} new word{x.left === 1 ? '' : 's'}
                </span>
              </span>
            </button>
          ))
        ) : (
          <p className="note">You’ve marked every word in these sets.</p>
        )}

        {strangers.length > 0 && (
          <>
            <h3>Familiar strangers</h3>
            <p className="note">Words you’ve met most that you haven’t marked known, each where it appears.</p>
            {strangers.map((x) => {
              const s = sets[x.k].sentences[x.n];
              const m = met.get(x.id);
              return (
                <button key={x.id} className="st fs2" data-testid="stranger-row" onClick={() => open(x.k, x.n)}>
                  <span className="t">
                    <b>{x.lemma}</b>
                    <span className={bl}>{m ? `met ${m}×` : ''}</span>
                  </span>
                  <span className="sx">
                    {splitWords(s).map((p, j) =>
                      typeof p === 'string' ? p : p.i === x.i ? <mark key={j}>{p.text}</mark> : p.text,
                    )}
                  </span>
                </button>
              );
            })}
          </>
        )}

        <h3>Known words per set</h3>
        <p className="note">How much of each set’s words you’ve marked known.</p>
        {rows.map((r) => (
          <button key={r.k} className="st" data-testid="set-row" data-set={sets[r.k].id} onClick={() => open(r.k, lastSentence(r.k))}>
            <span className="t">
              <b>{sets[r.k].title}</b>
              <span className={bl} data-testid="pct">
                {r.pct}% known
              </span>
            </span>
            <span className={`sbar ${bl}`}>
              <i style={{ width: `${r.pct}%` }} />
            </span>
            {r.left > 0 && r.left <= 4 && (
              <span className={`near ${bl}`}>
                Only {r.left} word{r.left === 1 ? '' : 's'} left you haven’t marked
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
