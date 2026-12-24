import { useEffect, useState } from 'react';
import { CardView } from './CardView';
import { SettingsSheet } from './SettingsSheet';
import { SETS } from './content';
import { DEFAULT_SETTINGS, knownId, loadKnown, loadSettings, saveSetting, setKnown, type Settings } from './db';

// Hello screen: a placeholder until the start screen and feed are built (plan step 5).
// For now it holds a plain Start button and the settings icon.
export function App() {
  const [screen, setScreen] = useState<'hello' | 'card'>('hello');
  const [startSet, setStartSet] = useState(0);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    loadSettings().then(setSettings, () => {});
    loadKnown().then(setKnownWords, () => {});
  }, []);

  // Known words, by dictionary form, shared by every set.
  const [knownWords, setKnownWords] = useState<Set<string>>(new Set());
  const toggleKnown = (language: string, lemma: string) => {
    const id = knownId(language, lemma);
    const nowKnown = !knownWords.has(id);
    setKnownWords((k) => {
      const n = new Set(k);
      if (nowKnown) n.add(id);
      else n.delete(id);
      return n;
    });
    void setKnown(language, lemma, nowKnown);
  };

  const change = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => ({ ...s, [key]: value }));
    void saveSetting(key, value);
  };

  if (screen === 'card')
    return (
      <CardView
        sets={SETS}
        startSet={startSet}
        settings={settings}
        known={knownWords}
        onToggleKnown={toggleKnown}
        onExit={() => setScreen('hello')}
      />
    );

  return (
    <main className="hello">
      <button className="icon gear" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            d="M4 7h10M18 7h2M4 17h4M12 17h8M16 4.5v5M10 14.5v5"
          />
        </svg>
      </button>
      <h1>Flow</h1>
      <button
        className="start"
        onClick={() => {
          setStartSet(Math.floor(Math.random() * SETS.length));
          setScreen('card');
        }}
      >
        Start
      </button>
      {settingsOpen && <SettingsSheet settings={settings} onChange={change} onClose={() => setSettingsOpen(false)} />}
    </main>
  );
}
