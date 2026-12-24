import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { FlowSet } from './content';
import type { Settings } from './db';
import { IDLE_MS, ENGAGE_MS, stayMs } from './engine/timing';
import { SentenceText, sentenceIds } from './SentenceText';
import { hush, speak } from './speech';
import type { Library } from './words';

export interface Page {
  key: number;
  k: number; // set
  n: number; // sentence
}

interface Props {
  sets: FlowSet[];
  lib: Library;
  settings: Settings;
  known: Set<string>;
  /** The set waiting behind Start, and the sentence it shows first. */
  preview: { k: number; n: number };
  /** Coming back from the card: the feed starts with this set, scrolled to it. */
  feedFirst: { k: number; n: number } | null;
  pickNext: (from: number) => number;
  onToggleKnown: (language: string, lemma: string) => void;
  onMet: (ids: string[]) => void;
  onOpen: (k: number, n: number) => void;
  onSettings: () => void;
  onSearch: () => void;
  /** A sheet (settings or search) is open: nothing comes alive behind it. */
  covered: boolean;
}

const randomOther = (count: number, not: number) => {
  if (count < 2) return 0;
  // "Sentences in order" (one switch for the whole app): the next one in written order, looping.
  if (inOrderNow) return (not + 1) % count;
  let n: number;
  do n = Math.floor(Math.random() * count);
  while (n === not);
  return n;
};

let inOrderNow = false;
const TOP_ZONE = 44; // a tap or hover along the top edge shows the set's title (as in Flow 2.2)

// The start screen, with the set feed below it (as in Flow 2.2): Start sits below the middle; scroll a little and
// the set behind it comes alive. Swipe up for the feed: one set per page, each moving on to another of its sentences.
export function Home(props: Props) {
  const { sets, lib, settings, known, preview, feedFirst, covered } = props;
  const cb = useRef(props);
  cb.current = props;
  inOrderNow = settings.inOrder;
  const feedRef = useRef<HTMLDivElement>(null);
  const dashRef = useRef<HTMLElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const keyN = useRef(0);
  const makePage = (k: number, n: number): Page => ({ key: keyN.current++, k, n });
  const morePages = (from: number, count: number) => {
    const out: Page[] = [];
    let f = from;
    for (let j = 0; j < count; j++) {
      const k = cb.current.pickNext(f);
      out.push(makePage(k, cb.current.settings.inOrder ? 0 : Math.floor(Math.random() * sets[k].sentences.length)));
      f = k;
    }
    return out;
  };
  const [pages, setPages] = useState<Page[]>(() =>
    feedFirst ? [makePage(feedFirst.k, feedFirst.n), ...morePages(feedFirst.k, 4)] : morePages(preview.k, 4),
  );
  const [ai, setAi] = useState(feedFirst ? 0 : -1); // the page in view; -1 is the start screen
  const [alive, setAlive] = useState(false);
  const [pvN, setPvN] = useState(preview.n);
  const [pvOut, setPvOut] = useState(false);
  const [reveal, setReveal] = useState(0);
  const [fadeKey, setFadeKey] = useState<number | null>(null);
  const lastAct = useRef(performance.now());
  const ft = useRef(0);
  const fdur = useRef(Infinity); // how long the page in view stays on its sentence
  const newStay = (p: Page | undefined) => {
    fdur.current = p ? stayMs(sets[p.k].sentences[p.n].text, cb.current.settings) : Infinity;
  };
  const sound = settings.sound;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const aiRef = useRef(ai);
  aiRef.current = ai;

  useEffect(() => setPvN(preview.n), [preview.k, preview.n]);

  const h0 = () => dashRef.current?.offsetHeight ?? window.innerHeight;
  const feedIndex = () => {
    const f = feedRef.current!;
    if (f.scrollTop < h0() - f.clientHeight * 0.5) return -1;
    return Math.round((f.scrollTop - h0()) / f.clientHeight);
  };

  // The start screen comes alive as soon as Start reaches the middle of the screen.
  const checkAlive = () => {
    if (cb.current.covered || feedIndex() >= 0 || !goRef.current) return setAlive(false);
    const r = goRef.current.getBoundingClientRect();
    const y = (r.top + r.bottom) / 2;
    setAlive(y > window.innerHeight * 0.3 && y < window.innerHeight * 0.72);
  };

  useLayoutEffect(() => {
    if (feedFirst && feedRef.current) feedRef.current.scrollTop = h0();
    if (feedFirst) {
      newStay(pages[0]);
      feedSay(pages[0]);
    }
    checkAlive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    checkAlive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covered]);
  useEffect(() => {
    const onResize = () => checkAlive();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      hush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const feedSay = (p: Page | undefined) => {
    if (!p || !cb.current.settings.sound) return;
    speak(sets[p.k].sentences[p.n].text);
  };

  const onScroll = () => {
    const k = feedIndex();
    if (k < 0) checkAlive();
    else setAlive(false);
    if (k !== aiRef.current) {
      aiRef.current = k;
      setAi(k);
      ft.current = 0;
      newStay(pagesRef.current[k]);
      lastAct.current = performance.now();
      if (k >= 0) feedSay(pagesRef.current[k]);
      else hush();
    }
    if (k >= pagesRef.current.length - 2) setPages((ps) => [...ps, ...morePages(ps[ps.length - 1].k, 3)]);
  };

  // The start screen's set: while alive, another of its sentences after each stay.
  useEffect(() => {
    if (!alive) return;
    let t: ReturnType<typeof setTimeout>;
    let n = pvN;
    const step = () => {
      setPvOut(true);
      t = setTimeout(() => {
        n = randomOther(sets[preview.k].sentences.length, n);
        setPvN(n);
        setPvOut(false);
        cb.current.onMet(sentenceIds(sets[preview.k], sets[preview.k].sentences[n]));
        t = setTimeout(step, stayMs(sets[preview.k].sentences[n].text, cb.current.settings));
      }, 350);
    };
    t = setTimeout(step, stayMs(sets[preview.k].sentences[pvN].text, cb.current.settings));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alive, preview.k]);

  // The feed page in view moves on to another sentence of its set after each stay, until 90 s pass with no touch.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(1000, Math.max(0, now - last));
      last = now;
      const k = aiRef.current;
      const p = pagesRef.current[k];
      if (k >= 0 && p && !cb.current.covered && now - lastAct.current < IDLE_MS) {
        ft.current += dt;
        if (fdur.current === Infinity) newStay(p);
        if (ft.current >= fdur.current) {
          ft.current = 0;
          const n = randomOther(sets[p.k].sentences.length, p.n);
          newStay({ ...p, n });
          setFadeKey(p.key);
          setTimeout(() => {
            setPages((ps) => ps.map((x) => (x.key === p.key ? { ...x, n } : x)));
            setFadeKey(null);
            cb.current.onMet(sentenceIds(sets[p.k], sets[p.k].sentences[n]));
            feedSay({ ...p, n });
          }, 300);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => {
      last = performance.now();
      if (document.hidden) hush();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [sets]);

  const onPageClick = (e: MouseEvent, p: Page) => {
    lastAct.current = performance.now();
    if (e.clientY < TOP_ZONE) return setReveal(performance.now() + 3000);
    const w = (e.target as HTMLElement).closest<HTMLElement>('.w');
    if (w) {
      // Tap a word you know: it turns known everywhere, and the page stays a little longer.
      const word = sets[p.k].sentences[p.n].words[Number(w.dataset.i)];
      if (word) cb.current.onToggleKnown(sets[p.k].language, word.lemma);
      ft.current = Math.min(ft.current, Math.max(0, fdur.current - ENGAGE_MS));
      return;
    }
    hush();
    cb.current.onOpen(p.k, p.n);
  };

  // A title shown by a tap or hover at the top edge fades again after a moment.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => tick((x) => x + 1), Math.max(0, reveal - performance.now()) + 20);
    return () => clearTimeout(t);
  }, [reveal]);
  const showTitle = reveal > performance.now();

  const pv = sets[preview.k];
  const touchless = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

  return (
    <div
      className={`feed ${alive ? 'alive' : ''}`}
      ref={feedRef}
      onScroll={onScroll}
      data-testid="home"
      data-alive={alive}
      data-page={ai}
      onPointerMove={(e) => {
        if (e.clientY < TOP_ZONE && aiRef.current >= 0) setReveal(performance.now() + 1500);
      }}
    >
      <main className="dash pg0" ref={dashRef} data-testid="start-screen">
        <div className="dh">
          <h1>Flow</h1>
          <div className="dhr">
            <span>Spanish</span>
            <button className="sbtn" aria-label="Settings and stats" onClick={props.onSettings}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <button className="sbtn" aria-label="Find by what you remember" onClick={props.onSearch}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
        <div className="bk" aria-hidden={!alive} data-testid="preview" data-set={pv.id}>
          <span className="bkt">{pv.title}</span>
          <div className={`pvs ${pvOut ? 'out' : ''}`} lang={pv.language} data-testid="preview-sentence">
            <div>
              <SentenceText set={pv} sentence={pv.sentences[pvN]} known={known} lib={lib} mode={sound ? 'shapes' : 'text'} />
            </div>
          </div>
        </div>
        <div className="stz">
          <button className="go" ref={goRef} onClick={() => cb.current.onOpen(preview.k, pvN)}>
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
              <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
            </svg>
            Start
          </button>
          <div className="sthint">scroll a little</div>
        </div>
        <div
          className="handle"
          role="button"
          tabIndex={0}
          aria-label="Show more sets"
          onClick={() => feedRef.current?.scrollTo({ top: h0(), behavior: 'smooth' })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              feedRef.current?.scrollTo({ top: h0(), behavior: 'smooth' });
            }
          }}
        >
          <i />
          <span>{touchless ? 'swipe up for more sets' : 'scroll for more sets'}</span>
        </div>
      </main>
      {pages.map((p, j) => {
        const st = sets[p.k];
        return (
          <section
            key={p.key}
            className={`pg ${showTitle && j === ai ? 'show' : ''}`}
            data-testid="feed-page"
            data-set={st.id}
            data-sentence={p.n}
            onClick={(e) => onPageClick(e, p)}
          >
            <div className="tt2">{st.title}</div>
            <div className={`fs ${fadeKey === p.key ? 'out' : ''}`} lang={st.language} data-testid="feed-sentence">
              <SentenceText set={st} sentence={st.sentences[p.n]} known={known} lib={lib} mode={sound ? 'shapes' : 'text'} />
            </div>
            <div className="fhint">Tap a word you know · tap elsewhere to step in</div>
          </section>
        );
      })}
    </div>
  );
}
