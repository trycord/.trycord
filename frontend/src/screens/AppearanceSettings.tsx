import { AdvancedSettings, SettingsModeControl, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useState } from 'react';
import { IPhoneHomeScreenGuide } from '../features/settings/IPhoneHomeScreenGuide';
import { useSettingsPresentation } from '../features/settings/presentation';
import { Link } from '../ui/Link';

import { APPEARANCE_PRESETS, applyAppearancePreset, storedAppearancePreset, type AppearancePreset } from '../platform/appearancePreset';
import { applyDensity, DENSITIES, storedDensity, type Density } from '../platform/appearance';
import { applyTheme, storedTheme, type ThemeChoice } from '../platform/theme';
import { applyVisualPreferences, DEFAULT_VISUAL, EFFECTS_BLUR_MAX, GLASS_TRANSPARENCY_MAX, storedVisualPreferences, type VisualPreferences } from '../platform/visualPreferences';
import { interfaceSoundsEnabled, setInterfaceSounds } from '../platform/interfaceSounds';
import { Button } from '../ui/primitives';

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
  icons: ['Navigation icon size', { standard: 'Standard', large: 'Large' }],
  motion: ['Interface motion', { system: 'Follow device', reduced: 'Reduce motion' }],
  profileEffects: ['Profile ambience', { show: 'Show ambience', hide: 'Hide ambience on this device' }],
} as const;

function VisualSettings() {
  const [values, setValues] = useState(storedVisualPreferences);
  function set(next: VisualPreferences) {
    setValues(next);
    applyVisualPreferences(next);
  }
  return <>
    <SettingsPanel id="surfaces" title="Surface treatment">
      <label className="ui-field">
        <span className="ui-field-label">Panel surfaces</span>
        <select className="ui-input" aria-label="Panel surfaces" value={values.panels}
          onChange={event => {
            const panels = event.currentTarget.value;
            if (panels === 'soft' || panels === 'solid' || panels === 'custom') set({ ...values, panels });
          }}>
          <option value="soft">Frosted glass</option>
          <option value="solid">Solid</option>
          <option value="custom">Custom glass</option>
        </select>
        <span className="ui-field-hint">High contrast and reduced-transparency preferences keep surfaces solid.</span>
      </label>
      <div className="tc-emberglass-samples" role="group" aria-label="Emberglass material previews">
        <span data-eg-material="obsidian-solid">Obsidian Solid</span>
        <span data-eg-material="smoked-glass">Smoked Glass</span>
        <span data-eg-material="frosted-glass">Frosted Glass</span>
        <span data-eg-material="ember-glass">Ember Glass</span>
        <span data-eg-material="crystal-glass">Crystal Glass</span>
      </div>
      {values.panels === 'custom' ? <label className="ui-field tc-glass-adjust">
        <span className="ui-field-label">Glass transparency</span>
        <input type="range" min={0} max={GLASS_TRANSPARENCY_MAX} value={values.glassTransparency}
          aria-label="Glass transparency" aria-valuetext={values.glassTransparency + '% transparent'} aria-describedby="tc-glass-coverage-note"
          onChange={event => set({ ...values, glassTransparency: event.currentTarget.valueAsNumber })} />
        <span className="tc-glass-swatch" aria-hidden="true" />
        <span className="ui-field-hint" id="tc-glass-coverage-note">{values.glassTransparency}% transparent · applied to panel backgrounds, not text.</span>
        <span className="ui-field-hint tc-glass-override">Your accessibility or data-saving preference keeps panels solid. This adjustment is saved for later.</span>
      </label> : null}
    </SettingsPanel>
    <SettingsPanel id="effects" title="Emberglass quality">
      <label className="ui-field">
        <span className="ui-field-label">Visual effects quality</span>
        <select className="ui-input" aria-label="Visual effects quality" value={values.effects} onChange={event => {
          const effects=event.currentTarget.value as VisualPreferences['effects'];
          set({ ...values, effects });
        }}>
          <option value="minimal">Minimal</option><option value="balanced">Balanced</option>
          <option value="enhanced">Enhanced</option><option value="ultra">Ultra</option><option value="custom">Custom</option>
        </select>
        <span className="ui-field-hint">Only floating panels use live blur. Accessibility and data saving override effect quality.</span>
      </label>
      <label className="ui-field">
        <span className="ui-field-label">Workspace illumination</span>
        <select className="ui-input" value={values.illumination}
          onChange={event => set({...values, illumination:event.currentTarget.value as VisualPreferences['illumination']})}>
          <option value="auto">Match visual quality</option><option value="off">Off</option>
          <option value="low">Subtle</option><option value="high">More pronounced</option>
        </select>
        <span className="ui-field-hint">Changes decorative workspace light, not text, focus, or status indicators.</span>
      </label>
      {values.effects==='custom'?<label className="ui-field">
        <span className="ui-field-label">Floating panel blur</span>
        <input type="range" min={0} max={EFFECTS_BLUR_MAX} value={values.effectsBlur}
          aria-label="Floating panel blur" aria-valuetext={values.effectsBlur + ' pixels'} onChange={event=>set({...values,effectsBlur:event.currentTarget.valueAsNumber})}/>
        <span className="ui-field-hint">{values.effectsBlur} px · disabled when panels are Solid.</span>
      </label>:null}
    </SettingsPanel>
    <AdvancedSettings title="Accent and accessibility">
      <SettingsPanel id="readability" title="Readability and style">
    <p className="tb-muted">Changes apply immediately and are saved on this browser only.</p>
    <div className="ts-settings-select-grid">
      {(Object.keys(preferences) as Array<keyof typeof preferences>).map((key) => {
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
      </SettingsPanel>
      <p><Link to="/settings/themes">Open theme tools to build or import a full palette</Link></p>
    </AdvancedSettings>
  </>;
}

export function AppearanceSettings() {
  const [preset, setPreset] = useState(storedAppearancePreset);
  const [theme, setTheme] = useState<ThemeChoice>(storedTheme);
  const [sounds, setSounds] = useState(interfaceSoundsEnabled);
  const [soundError, setSoundError] = useState(false);
  const [density, setDensity] = useState<Density>(() => storedDensity(undefined, preset));
  const changeDensity = (choice: Density) => setDensity(applyDensity(choice, document.documentElement, undefined, preset));
  const mode = useSettingsPresentation();

  const prefersLight = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: light)').matches;


  function changePreset(choice: AppearancePreset) {
    setPreset(choice);
    applyAppearancePreset(choice);
    applyTheme(theme, document.documentElement, prefersLight);
    setDensity(applyDensity(storedDensity(undefined, choice), document.documentElement, undefined, choice));
  }

  return (
    <SettingsPage title="Appearance" summary="Choose how Trycord looks and how much detail it shows. Changes apply immediately.">
      <IPhoneHomeScreenGuide />
      <SettingsPanel id="settings-view" title="Settings view" description="Basic shows common settings first. Advanced shows all sections and controls. Switching views does not change your settings.">
        <SettingsModeControl />
      </SettingsPanel>

      <SettingsPanel id="interface-sounds" title="Interface sounds"
        description="Quiet feedback for navigation and selected controls. Off by default and saved in this browser. This does not change call audio, music or notifications.">
        <label className="tb-inline-field" data-no-interface-sound>
          <input type="checkbox" role="switch" checked={sounds} onChange={event => {
            const enabled = event.currentTarget.checked;
            if (setInterfaceSounds(enabled)) { setSounds(enabled); setSoundError(false); }
            else setSoundError(true);
          }} /> Interface sounds
        </label>
        {soundError ? <p role="status">This browser did not let Trycord save the sound preference.</p> : null}
      </SettingsPanel>

      <SettingsPanel id="preset" title="Appearance preset"
        description="Each preset has its own look and spacing. Your surfaces and accessibility settings stay the same.">
        <fieldset className="tc-preset-picker">
          <legend className="tc-preset-label">Choose a preset</legend>
          {APPEARANCE_PRESETS.map(option => <label key={option.id} className="tc-preset-choice" data-preview={option.id}>
            <input type="radio" name="appearance-preset" value={option.id} checked={preset === option.id}
              onChange={() => changePreset(option.id)} />
            <span className="tc-preset-art" aria-hidden="true"><i /><i /><i /></span>
            <span><strong>{option.name}</strong><small>{option.description}</small></span>
          </label>)}
        </fieldset>
      </SettingsPanel>

      <SettingsPanel id="colour" title="Colour mode">
        {preset !== 'ember' ? <p className="tb-muted">{preset === 'paper' ? 'Paper uses light colours.' : `${preset === 'frost' ? 'Frost' : 'Slate'} uses dark colours.`} Ember remembers your Dark, Light or System choice.</p>
          : mode === 'basic' ? <label className="ui-field">
          <span className="ui-field-label">Choose colour mode</span>
          <select className="ui-input" value={theme} onChange={event => {
            const next = event.target.value as ThemeChoice;
            setTheme(next);
            applyTheme(next, document.documentElement, prefersLight);
          }}>{THEMES.map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select>
        </label> : <div className="ts-settings-choice-rows">
          {THEMES.map(([value, label, text]) => (
            <div key={value} className="tb-inline">
              <span className="tb-list-main">
                <span className="tb-list-title">{label}</span>
                <span className="tb-list-sub">{text}</span>
              </span>
              <Button
                tone={theme === value ? 'primary' : 'quiet'}
                aria-label={label + ' colour mode'}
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
        </div>}
      </SettingsPanel>
      <SettingsPanel id="density" title="Spacing">
        {mode === 'basic' ? <label className="ui-field">
          <span className="ui-field-label">Choose spacing</span>
          <select className="ui-input" value={density} onChange={event => changeDensity(event.target.value as Density)}>
            {DENSITIES.map(value => <option value={value} key={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
          </select>
        </label> : <div className="ts-settings-choice-rows">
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
                aria-label={value.charAt(0).toUpperCase() + value.slice(1) + ' spacing'}
                aria-pressed={density === value}
                onClick={() => changeDensity(value)}
              >
                {density === value ? 'In use' : 'Use'}
              </Button>
            </div>
          ))}
        </div>}
      </SettingsPanel>
      <VisualSettings />
    </SettingsPage>
  );
}
