import type { CSSProperties } from 'react';
import type { FlowSet, Sentence } from './content';
import { idOf, shapeOf, splitWords, type Library } from './words';

export type TextMode = 'text' | 'check' | 'shapes' | 'sound';

interface Props {
  set: FlowSet;
  sentence: Sentence;
  known: Set<string>;
  lib: Library;
  mode: TextMode;
  /** The word being spoken (listening), or -1. */
  lit?: number;
  /** Read-aloud: known words show, but can't be changed. */
  locked?: boolean;
  /** Words dissolving (sound switching on or off) or coming back in. */
  fade?: 'out' | 'in' | null;
}

const NOTE_ICON = (
  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" />
    <path d="M15.5 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/**
 * A sentence as Flow 2.2 shows it. Text: words you know are green. Check: the words to work out are yellow and
 * every other new word has its meaning above it. Shapes (listening): each word hides behind a shape sized by its
 * length. Sound (listening's check): one new word stays a yellow shape for your ear, every other new word shows
 * its meaning and spelling above its shape, and a small speaker under each shape plays it.
 */
export function SentenceText({ set, sentence, known, lib, mode, lit = -1, locked = false, fade = null }: Props) {
  const a = lib.analyse(set, sentence, known);
  const ear = a.ready.size ? a.ready : new Set(a.unknown.slice(0, 1)); // always at least one word left to the ear
  const parts = splitWords(sentence);
  let order = 0;
  const fadeStyle = (): CSSProperties | undefined => (fade ? { transitionDelay: `${order++ * 40}ms` } : undefined);
  const wordClass = (i: number, extra = '') => {
    const id = a.ids[i];
    const k = known.has(id);
    const ready = !k && (mode === 'sound' ? ear.has(id) : a.ready.has(id));
    return `w ${extra} ${k ? 'k' : ''} ${ready && (mode === 'check' || mode === 'sound') ? 't' : ''} ${locked ? 'locked' : ''} ${fade ? `f-${fade}` : ''}`;
  };
  const common = (i: number) => ({
    'data-i': i,
    'data-testid': 'word',
    'aria-disabled': locked || undefined,
  });

  if (mode === 'shapes' || mode === 'sound') {
    const words = parts.filter((p): p is { text: string; i: number } => typeof p !== 'string');
    return (
      <>
        {words.map((p, n) => {
          const w = sentence.words[p.i];
          const id = a.ids[p.i];
          const style = { '--n': Math.min(p.text.length, 10), ...fadeStyle() } as CSSProperties;
          const tok = (
            <span
              key={n}
              className={wordClass(p.i, `tok ${lit === p.i ? 'now' : ''}`)}
              {...common(p.i)}
              role="button"
              aria-label={`Word ${n + 1}`}
              style={style}
            >
              {shapeOf(p.text)}
            </span>
          );
          if (mode === 'shapes') return [tok, n < words.length - 1 ? ' ' : null];
          const spelled = !known.has(id) && !ear.has(id);
          return (
            <span className="pw" key={n}>
              <span className="lb" data-testid={spelled ? 'spelled' : undefined}>
                {spelled && (
                  <>
                    <small>{w.meaning}</small>
                    {p.text}
                  </>
                )}
              </span>
              {tok}
              <button className="nt" data-i={p.i} aria-label={`Hear word ${n + 1}`}>
                {NOTE_ICON}
              </button>
            </span>
          );
        })}
      </>
    );
  }

  return (
    <>
      {parts.map((p, k) => {
        if (typeof p === 'string') return p;
        const w = sentence.words[p.i];
        const id = a.ids[p.i];
        const span = (
          <span key={k} className={wordClass(p.i)} {...common(p.i)} style={fadeStyle()}>
            {p.text}
          </span>
        );
        if (mode === 'check' && !known.has(id) && !a.ready.has(id))
          return (
            <ruby key={k}>
              {span}
              <rt data-testid="meaning">{w.meaning}</rt>
            </ruby>
          );
        return span;
      })}
    </>
  );
}

/** The plain text of a sentence's words with their ids, for counting words met. */
export const sentenceIds = (set: FlowSet, s: Sentence) => s.words.map((w) => idOf(set, w.lemma));
