// Appearance, rebuilt from zero on the real preference engines.
//
// Theme and density are not labels that change themselves: each choice is
// applied to the root element and remembered, and the stylesheet answers the
// root attribute. A preference whose engine does not exist is not offered.

import { useEffect, useState } from 'react';

import { applyDensity, DENSITIES, storedDensity, type Density } from '../platform/appearance';
import { applyTheme, storedTheme, type ThemeChoice } from '../platform/theme';
import { applyVisualPreferences, DEFAULT_VISUAL, storedVisualPreferences, type VisualPreferences } from '../platform/visualPreferences';
import { Button, Card } from '../ui/primitives';

const THEMES: ReadonlyArray<readonly [ThemeChoice, string, string]> = [
  ['dark', 'Dark', 'Charcoal background. Accent color can be set separately.'],
  ['light', 'Light', 'The same identity on a light ground.'],
  ['system', 'System', 'Follow what this device asks for.'],
];

const preferences = {
  accent: ['Accent colour', { neutral: 'Neutral', ember: 'Ember orange', teal: 'Sea glass', violet: 'Iris violet' }],
  font: ['Interface font', { trycord: 'Trycord', system: 'Device default', mono: 'Monospace' }],
  text: ['Message text size', { normal: 'Normal', large: 'Large', largest: 'Extra large' }],
  contrast: ['Interface contrast', { standard: 'Standard', high: 'High contrast' }],
  panels: ['Panel surfaces', { solid: 'Solid', soft: 'Soft transparency' }],
  icons: ['Navigation icon size', { standard: 'Standard', large: 'Large' }],
  motion: ['Interface motion', { system: 'Follow device', reduced: 'Reduce motion' }],
} as const;

function VisualSettings() {
  const [values, setValues] = useState(storedVisualPreferences);
  function set(next: VisualPreferences) {
    setValues(next);
    applyVisualPreferences(next);
  }
  return <Card title="Readability and style">
    <p className="tb-muted">Changes apply immediately and are saved on this browser only.</p>
    <div className="tb-stack">
      {(Object.keys(preferences) as Array<keyof VisualPreferences>).map((key) => {
        const [label, choices] = preferences[key];
        return <label className="ui-field" key={key}>
          <span className="ui-field-label">{label}</span>
          <select className="ui-input" aria-label={label} value={values[key]}
            onChange={(event) => set({ ...values, [key]: event.target.value })}>
            {Object.entries(choices).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
          </select>
        </label>;
      })}
      <div className="tb-form-actions">
        <Button tone="quiet" onClick={() => set(DEFAULT_VISUAL)}>Reset readability and style</Button>
      </div>
    </div>
  </Card>;
}

export function AppearanceSettings() {
  const [theme, setTheme] = useState<ThemeChoice>(storedTheme);
  const [density, setDensity] = useState<Density>(storedDensity);

  const prefersLight = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: light)').matches;

  // A system choice is a live one: when the device changes, the interface
  // changes with it.
  useEffect(() => {
    if (theme !== 'system' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => { applyTheme('system', document.documentElement, media.matches); };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [theme]);

  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Appearance</h1>
          <p className="tb-lede">Colours and how much air the interface carries.</p>
        </div>
      </header>

      <Card title="Theme">
        <div className="tb-stack">
          {THEMES.map(([value, label, text]) => (
            <div key={value} className="tb-inline">
              <span className="tb-list-main">
                <span className="tb-list-title">{label}</span>
                <span className="tb-list-sub">{text}</span>
              </span>
              <Button
                tone={theme === value ? 'primary' : 'quiet'}
                aria-pressed={theme === value}
                onClick={() => {
                  setTheme(value);
                  applyTheme(value, document.documentElement, prefersLight);
                }}
              >
                {theme === value ? 'In use' : 'Use'}
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <VisualSettings />
      <Card title="Density">
        <div className="tb-stack">
          {DENSITIES.map((value) => (
            <div key={value} className="tb-inline">
              <span className="tb-list-main">
                <span className="tb-list-title">{value.charAt(0).toUpperCase() + value.slice(1)}</span>
                <span className="tb-list-sub">
                  {value === 'compact' ? 'Tighter rows and smaller gaps.'
                    : value === 'spacious' ? 'Roomier rows and larger gaps.'
                      : 'The default balance.'}
                </span>
              </span>
              <Button
                tone={density === value ? 'primary' : 'quiet'}
                aria-pressed={density === value}
                onClick={() => setDensity(applyDensity(value))}
              >
                {density === value ? 'In use' : 'Use'}
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </main>
  );
}
