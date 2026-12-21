import { PACE_MAX, PACE_MIN, PACE_STEP } from './engine/timing';
import type { Settings } from './db';

interface Props {
  settings: Settings;
  onChange: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  onClose: () => void;
}

// Settings for this build: pace and in order. The rest of settings (and stats) come in plan step 8.
export function SettingsSheet({ settings, onChange, onClose }: Props) {
  return (
    <div className="sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sbox" role="dialog" aria-label="Settings">
        <div className="stop">
          <h2>Settings</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <section className="grp">
          <h3>Reading</h3>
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
      </div>
    </div>
  );
}
