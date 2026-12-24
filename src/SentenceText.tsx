import type { CSSProperties, ReactNode } from 'react';
import type { FlowSet, Sentence } from './content';
import { groupings, idOf, shapeOf, splitWords, type Library } from './words';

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

  // Text and Check (as in Flow 2.2): words sit in their likely groupings; in Check, a phrase with a new word in it
  // gets one meaning across its words, and every other new word not left to work out gets its own.
  const { phraseAt, chunks, tail } = groupings(sentence);
  const needs = (i: number) => !known.has(a.ids[i]) && !a.ready.has(a.ids[i]);
  const check = mode === 'check';
  const lead = typeof parts[0] === 'string' ? parts[0] : '';
  const wordEl = (i: number) => (
    <span key={`w${i}`} className={wordClass(i)} {...common(i)} data-p={phraseAt[i]?.meaning} style={fadeStyle()}>
      {sentence.words[i].word}
    </span>
  );
  return (
    <>
      {lead}
      {chunks.map((c) => {
        const inner: ReactNode[] = [];
        for (let i = c.a; i <= c.b; ) {
          const p = phraseAt[i];
          if (p && p.start === i) {
            const end = Math.min(p.end, c.b);
            const kids: ReactNode[] = [];
            for (let j = i; j <= end; j++) {
              kids.push(wordEl(j));
              if (j < end) kids.push(tail[j]);
            }
            let any = false;
            for (let j = i; j <= end; j++) any = any || needs(j);
            inner.push(
              check && any ? (
                <ruby key={`p${i}`} className="ph">
                  {kids}
                  <rt data-testid="phrase-meaning">{p.meaning}</rt>
                </ruby>
              ) : (
                <span key={`p${i}`} className="ph">
                  {kids}
                </span>
              ),
            );
            if (end < c.b) inner.push(tail[end]);
            i = end + 1;
            continue;
          }
          inner.push(
            check && !p && needs(i) ? (
              <ruby key={`r${i}`}>
                {wordEl(i)}
                <rt data-testid="meaning">{sentence.words[i].meaning}</rt>
              </ruby>
            ) : (
              wordEl(i)
            ),
          );
          if (i < c.b) inner.push(tail[i]);
          i++;
        }
        return [
          <span key={`c${c.a}`} className="ch" data-testid="grouping">
            {inner}
          </span>,
          tail[c.b],
        ];
      })}
    </>
  );
}

/** The plain text of a sentence's words with their ids, for counting words met. */
export const sentenceIds = (set: FlowSet, s: Sentence) => s.words.map((w) => idOf(set, w.lemma));
