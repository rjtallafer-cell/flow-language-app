import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FlowSet } from './content';
import { SentenceText } from './SentenceText';
import { deaccent, type Library } from './words';

interface Props {
  sets: FlowSet[];
  lib: Library;
  known: Set<string>;
  /** Recent sets, most recent first, each with the sentence you were last on. */
  recent: { k: number; n: number }[];
  onOpen: (k: number, n: number) => void;
  onClose: () => void;
}

const MAX_HITS = 6;

/** Sentences whose Spanish holds the letters (accents ignored), or, from three letters, whose meanings start with them. */
export function searchSets(sets: FlowSet[], query: string) {
  const q = deaccent(query.trim());
  const out: { k: number; n: number }[] = [];
  if (q.length < 2) return out;
  sets.forEach((s, k) =>
    s.sentences.forEach((x, n) => {
      if (out.length >= MAX_HITS) return;
      const en = q.length >= 3 && x.words.some((w) => deaccent(w.meaning).split(/[^a-z']+/).some((p) => p.startsWith(q)));
      if (deaccent(x.text).includes(q) || en) out.push({ k, n });
    }),
  );
  return out;
}

// Search (as in Flow 2.2): "Find by what you remember". Empty, it shows your recent sets first, with See more.
export function SearchSheet({ sets, lib, known, recent, onOpen, onClose }: Props) {
  const [q, setQ] = useState('');
  const [recentN, setRecentN] = useState(4);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const hits = searchSets(sets, q);
  const hit = (o: { k: number; n: number }, j: number, style?: CSSProperties) => (
    <button
      key={`${o.k}:${o.n}:${j}`}
      className="hit"
      data-testid="hit"
      data-set={sets[o.k].id}
      data-sentence={o.n}
      style={style}
      lang={sets[o.k].language}
      onClick={() => {
        onClose();
        onOpen(o.k, o.n);
      }}
    >
      <SentenceText set={sets[o.k]} sentence={sets[o.k].sentences[o.n]} known={known} lib={lib} mode="text" />
    </button>
  );

  return (
    <div className="sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sbox" role="dialog" aria-label="Find by what you remember">
        <label htmlFor="q" className="slabel">
          Find by what you remember
        </label>
        <input
          id="q"
          ref={input}
          type="search"
          placeholder="A word or bit of a phrase, Spanish or English"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="hits">
          {deaccent(q.trim()).length < 2 ? (
            recent.length > 0 && (
              <>
                <h3 className="rh">Recent sets</h3>
                {recent.slice(0, recentN).map((o, j) => hit(o, j, { opacity: Math.max(0.5, 1 - j * 0.15) }))}
                {recent.length > recentN && (
                  <button className="more" onClick={() => setRecentN((n) => n + 8)}>
                    See more
                  </button>
                )}
              </>
            )
          ) : hits.length ? (
            hits.map((o, j) => hit(o, j))
          ) : (
            <p className="note">Nothing matches that yet.</p>
          )}
        </div>
        <p className="note">Tap outside to close.</p>
      </div>
    </div>
  );
}
