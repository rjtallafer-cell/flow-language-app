import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CardView } from './CardView';
import { Home } from './Home';
import { SearchSheet } from './SearchSheet';
import { SettingsSheet } from './SettingsSheet';
import { SETS } from './content';
import {
  DEFAULT_SETTINGS,
  addKnown,
  addMet,
  clearKnown,
  knownId,
  loadKnown,
  loadMet,
  loadSettings,
  loadVisits,
  putVisit,
  saveSetting,
  setKnown,
  type Settings,
  type Visit,
} from './db';
import { Library, STARTER, pickSet } from './words';

type Screen = { name: 'home'; feedFirst: { k: number; n: number } | null; key: number } | { name: 'card'; k: number; n: number; key: number };

const RECENT_MAX = 20;

// The app: the start screen with the feed below it, and the card view on top (as in Flow 2.2).
export function App() {
  const lib = useMemo(() => new Library(SETS), []);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [knownWords, setKnownWords] = useState<Set<string>>(new Set());
  const [met, setMet] = useState<Map<string, number>>(new Map());
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'home', feedFirst: null, key: 0 });
  const [sheet, setSheet] = useState<'settings' | 'search' | null>(null);
  const recentPicks = useRef<number[]>([]);
  const state = useRef({ settings, knownWords, visits });
  state.current = { settings, knownWords, visits };

  const indexOf = useCallback((setId: string) => SETS.findIndex((s) => s.id === setId), []);
  const lastSentence = useCallback(
    (k: number) => {
      const v = state.current.visits.find((x) => x.setId === SETS[k].id);
      return v && v.sentence < SETS[k].sentences.length ? v.sentence : 0;
    },
    [],
  );

  // The first set behind Start: the one you were on last, or the one that fits what you know best.
  const firstSet = (vs: Visit[], known: Set<string>) => {
    const last = vs.map((v) => indexOf(v.setId)).find((k) => k >= 0);
    if (last !== undefined) return last;
    return SETS.map((_, k) => k).sort((a, b) => lib.fit(b, known) - lib.fit(a, known) || Math.random() - 0.5)[0];
  };
  const [preview, setPreview] = useState(() => ({ k: firstSet([], new Set()), n: 0 }));

  useEffect(() => {
    Promise.all([loadSettings(), loadKnown(), loadMet(), loadVisits()]).then(
      ([s, k, m, v]) => {
        setSettings(s);
        setKnownWords(k);
        setMet(m);
        setVisits(v);
        const first = firstSet(v, k);
        const visit = v.find((x) => x.setId === SETS[first].id);
        setPreview({ k: first, n: visit && visit.sentence < SETS[first].sentences.length ? visit.sentence : 0 });
        setLoaded(true);
      },
      () => setLoaded(true),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listening turns the whole app to its night colours (as in Flow 2.2).
  useEffect(() => {
    document.documentElement.dataset.place = settings.sound ? 'listen' : 'read';
  }, [settings.sound]);

  const toggleKnown = useCallback((language: string, lemma: string) => {
    const id = knownId(language, lemma);
    const nowKnown = !state.current.knownWords.has(id);
    setKnownWords((k) => {
      const n = new Set(k);
      if (nowKnown) n.add(id);
      else n.delete(id);
      return n;
    });
    void setKnown(language, lemma, nowKnown);
  }, []);

  const change = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => ({ ...s, [key]: value }));
    void saveSetting(key, value);
  }, []);

  /** Which set comes next, by the chosen way of picking (Nearby or Random). */
  const pickNext = useCallback(
    (from: number) => {
      const s = state.current.settings;
      const k = pickSet(lib, state.current.knownWords, s.pick, from, recentPicks.current, s.pick === 'near' ? 0.7 : 0);
      recentPicks.current = [...recentPicks.current, k].slice(-6);
      return k;
    },
    [lib],
  );

  const onMet = useCallback((ids: string[]) => {
    setMet((m) => {
      const n = new Map(m);
      for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1);
      return n;
    });
    void addMet(ids);
  }, []);

  /** Where you are in a set: it goes to the top of your recent sets, with this sentence remembered. */
  const onVisit = useCallback((k: number, n: number) => {
    const v: Visit = { setId: SETS[k].id, at: Date.now(), sentence: n };
    setVisits((vs) => [v, ...vs.filter((x) => x.setId !== v.setId)]);
    void putVisit(v);
  }, []);

  const open = (k: number, n: number) => {
    setSheet(null);
    recentPicks.current = [...recentPicks.current.filter((x) => x !== k), k].slice(-6);
    onVisit(k, n);
    setScreen((s) => ({ name: 'card', k, n, key: s.key + 1 }));
  };

  const changeSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    change(key, value);
    if (key === 'pick') {
      const k = pickSet(lib, knownWords, value as Settings['pick'], preview.k, [], value === 'near' ? 0.35 : 0);
      setPreview({ k, n: lastSentence(k) });
    }
  };

  const recent = visits
    .map((v) => ({ k: indexOf(v.setId), n: v.sentence }))
    .filter((o) => o.k >= 0 && o.n < SETS[o.k].sentences.length)
    .slice(0, RECENT_MAX);

  // Wait for saved data (a moment), so the start screen opens with your own set and settings.
  if (!loaded) return null;

  return (
    <>
      {screen.name === 'home' ? (
        <Home
          key={`home-${screen.key}-${preview.k}`}
          sets={SETS}
          lib={lib}
          settings={settings}
          known={knownWords}
          preview={preview}
          feedFirst={screen.feedFirst}
          pickNext={pickNext}
          onToggleKnown={toggleKnown}
          onMet={onMet}
          onOpen={open}
          onSettings={() => setSheet('settings')}
          onSearch={() => setSheet('search')}
          covered={sheet !== null}
        />
      ) : (
        <CardView
          key={`card-${screen.key}`}
          sets={SETS}
          lib={lib}
          startSet={screen.k}
          startSentence={screen.n}
          settings={settings}
          known={knownWords}
          onToggleKnown={toggleKnown}
          onSetting={change}
          pickNext={pickNext}
          onMet={onMet}
          onVisit={onVisit}
          onExit={(k, n) => setScreen((s) => ({ name: 'home', feedFirst: { k, n }, key: s.key + 1 }))}
          onHome={(k) => {
            setPreview({ k, n: lastSentence(k) });
            setScreen((s) => ({ name: 'home', feedFirst: null, key: s.key + 1 }));
          }}
        />
      )}
      {sheet === 'settings' && (
        <SettingsSheet
          settings={settings}
          onChange={changeSetting}
          onClose={() => setSheet(null)}
          sets={SETS}
          lib={lib}
          known={knownWords}
          met={met}
          lastSentence={lastSentence}
          onAddCommon={() => {
            const language = SETS[0]?.language ?? 'es';
            setKnownWords((k) => new Set([...k, ...STARTER.map((l) => knownId(language, l))]));
            void addKnown(language, STARTER);
          }}
          onClearKnown={() => {
            setKnownWords(new Set());
            void clearKnown();
          }}
          onOpen={open}
        />
      )}
      {sheet === 'search' && (
        <SearchSheet sets={SETS} lib={lib} known={knownWords} recent={recent} onOpen={open} onClose={() => setSheet(null)} />
      )}
    </>
  );
}
