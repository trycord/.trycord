import { SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
import { useCallback, useEffect, useState } from 'react';
import { builtinPalette, checkPersonalPackage, PALETTE_KEYS, readPersonalPalette, savePersonalPalette,
  type PersonalPalette } from '../platform/personalPalette';
import { Api, type InstanceThemes } from '../platform/api';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';
import { Dialog } from '../ui/overlays';
import { applyVisualPreferences, storedVisualPreferences } from '../platform/visualPreferences';
import { Button, Card, Notice } from '../ui/primitives';

const labels = { accent: 'Accent', pg: 'Background', base: 'Surface', txt: 'Text' } as const;

function downloadPackage(data: unknown, filename: string) {
  const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(address), 1000);
}

export function ThemePackages() {
  const [seam, setSeam] = useState(() => storedVisualPreferences().workspaceSeam === 'on');
  const [active, setActive] = useState(readPersonalPalette);
  const [draft, setDraft] = useState<PersonalPalette>(() => active || ({ name: 'My Trycord theme', version: '1.0.0', tokens: builtinPalette() }));
  const [input, setInput] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const result = checkPersonalPackage({ schemaVersion: 1, ...draft }, builtinPalette());

  function previewPackage(raw: string) {
    setStatus('');
    setProblems([]);
    try {
      if (raw.length > 32_768) throw new Error('Theme packages are limited to 32 KB.');
      const checked = checkPersonalPackage(JSON.parse(raw), builtinPalette());
      if (!checked.palette) { setProblems(checked.problems); return; }
      setDraft(checked.palette);
      setStatus('Loaded into the preview. It has not been applied.');
    } catch (error) {
      setProblems([error instanceof SyntaxError ? 'That is not valid theme package JSON.'
        : error instanceof Error ? error.message : 'The package could not be opened.']);
    }
  }

  function apply(palette: PersonalPalette | null) {
    setStatus('');
    setProblems([]);
    try {
      savePersonalPalette(palette);
      setActive(palette);
      setStatus(palette ? 'Theme applied on this browser.' : 'Built-in colours restored.');
    } catch { setProblems(['This browser did not allow saving the theme.']); }
  }

  function download() {
    if (!result.palette) return;
    downloadPackage({ schemaVersion: 1, ...result.palette }, 'trycord-theme.json');
  }

  return <SettingsPage title="Theme tools" summary="Build, preview or share a palette. Your personal palette stays in this browser.">
    {problems.length ? <Notice tone="bad"><ul>{problems.map(problem => <li key={problem}>{problem}</li>)}</ul></Notice> : null}
    {status ? <p className="tb-muted" role="status">{status}</p> : null}
    <SettingsPanel id="workspace-light" title="Workspace lighting"
      description="A narrow accent along the workspace edge. Available in dark glass themes. Saved in this browser without changing call or profile effects.">
      <label className="tb-inline-field">
        <input type="checkbox" role="switch" checked={seam} onChange={event => {
          const enabled = event.currentTarget.checked;
          applyVisualPreferences({ ...storedVisualPreferences(), workspaceSeam: enabled ? 'on' : 'off' });
          setSeam(enabled);
        }} /> Ambient seam lighting
      </label>
    </SettingsPanel>
    <SettingsPanel id="palette" title="Personal palette">
      <div className="tb-stack">
        <p className="tb-muted">{active ? 'Active: ' + active.name + '. Turn it off to follow your colour mode and accent settings.'
          : 'Using the built-in colours. Solid and Frosted Glass still work with a personal palette.'}</p>
        <label className="ui-field">Theme name<input className="ui-input" value={draft.name} maxLength={128}
          onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} /></label>
        <div className="tb-colour-fields">{PALETTE_KEYS.map(key => <label className="ui-field" key={key}>{labels[key]}
          <input type="color" value={draft.tokens[key]} onChange={event => setDraft({
            ...draft, tokens: { ...draft.tokens, [key]: event.currentTarget.value },
          })} />
          <code>{draft.tokens[key]}</code></label>)}</div>
        <div className="tb-palette-preview" style={{ backgroundColor: draft.tokens.pg, color: draft.tokens.txt }}>
          <div style={{ backgroundColor: draft.tokens.base }}>
            Preview <span style={{ borderColor: draft.tokens.accent }}>Accent</span>
          </div>
        </div>
        {!result.palette ? <ul className="tb-muted">{result.problems.map(error => <li key={error}>{error}</li>)}</ul> : null}
        <div className="tb-form-actions">
          <Button disabled={!result.palette} onClick={() => { if (result.palette) apply(result.palette); }}>Apply personal theme</Button>
          <Button tone="quiet" disabled={!result.palette} onClick={download}>Export theme</Button>
          {active ? <Button tone="quiet" onClick={() => apply(null)}>Restore built-in colours</Button> : null}
        </div>
      </div>
    </SettingsPanel>
    <SettingsPanel id="import" title="Import theme package">
      <div className="tb-stack">
        <label className="ui-field">Theme package JSON
          <textarea className="ui-input" rows={6} value={input} spellCheck={false} maxLength={32_768}
            onChange={event => setInput(event.currentTarget.value)} />
        </label>
        <label className="ui-field">Choose a theme file
          <input className="ui-input" type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            if (file.size > 32_768) { setProblems(['Theme packages are limited to 32 KB.']); return; }
            void file.text().then(value => { setInput(value); previewPackage(value); }).catch(() => setProblems(['The file could not be read.']));
          }} />
        </label>
        <Button tone="quiet" disabled={!input.trim()} onClick={() => previewPackage(input)}>Preview package</Button>
      </div>
    </SettingsPanel>
    <InstanceThemePackages candidate={result.palette} />
  </SettingsPage>;
}

function InstanceThemePackages({ candidate }: { candidate?: PersonalPalette }) {
  const canManage = useStore(session).user?.isAdmin === true;
  const [inventory, setInventory] = useState<InstanceThemes | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{ type: 'install'; palette: PersonalPalette } | { type: 'rollback' } | null>(null);
  const close = useCallback(() => setConfirmation(null), []);

  const load = useCallback(async () => {
    try {
      const current = await Api.instanceThemes();
      setInventory(current);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Instance packages could not be loaded.');
      return false;
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function apply() {
    if (!confirmation || !canManage || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (confirmation.type === 'install') await Api.installInstanceTheme({ schemaVersion: 1, ...confirmation.palette });
      else await Api.rollbackInstanceTheme();
      setConfirmation(null);
      const refreshed = await load();
      setStatus(refreshed ? 'Instance package updated.' : 'Change saved; the package list could not be refreshed.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The instance package could not be changed.'); }
    finally { setBusy(false); }
  }

  return <Card title="Instance theme packages">
    <div className="tb-stack">
      {error && !confirmation ? <Notice tone="bad">{error}</Notice> : null}
      {status ? <p className="tb-muted" role="status">{status}</p> : null}
      {inventory ? <>
        <p className="tb-muted">Active on the instance: {inventory.active?.name || 'Built-in Ember'}.</p>
        {(inventory.themes || []).length ? <ul className="tb-list">
          {(inventory.themes || []).map(theme => <li className="tb-list-row" key={theme.id}>
            <span className="tb-list-main"><span className="tb-list-title">{theme.name}</span>
              <span className="tb-list-sub">Version {theme.version}{theme.id === inventory.active?.id ? ' · Active' : ''}</span></span>
            <Button tone="quiet" aria-label={'Export ' + theme.name}
              onClick={() => void Api.exportInstanceTheme(theme.id)
                .then(value => downloadPackage(value, 'trycord-instance-theme.json'))
                .catch(reason => setError(reason instanceof Error ? reason.message : 'The package could not be exported.'))}>Export</Button>
          </li>)}
        </ul> : <p className="tb-muted">No instance packages installed.</p>}
        {canManage ? <div className="tb-form-actions">
          <Button tone="quiet" disabled={!candidate || busy} onClick={() => {
            if (candidate) setConfirmation({ type: 'install', palette: candidate });
          }}>Install preview on instance</Button>
          {inventory.active && (inventory.themes?.length || 0) > 1 ? <Button tone="quiet" disabled={busy}
            onClick={() => setConfirmation({ type: 'rollback' })}>Roll back instance theme</Button> : null}
        </div> : null}
      </> : error ? <Button tone="quiet" onClick={() => { setError(''); void load(); }}>Retry</Button>
        : <p role="status">Reading instance themes…</p>}
    </div>
    {confirmation ? <Dialog open title={confirmation.type === 'install' ? 'Install this theme on the instance?' : 'Roll back the instance theme?'}
      onClose={() => { if (!busy) close(); }}
      description={confirmation.type === 'install'
        ? 'This makes ' + confirmation.palette.name + ' the active instance package. It does not replace anyone’s personal settings.'
        : 'The previous instance package will become active again.'}
      actions={<><Button tone="quiet" disabled={busy} onClick={close}>Cancel</Button>
        <Button disabled={busy} onClick={() => void apply()}>{busy ? 'Saving…' : confirmation.type === 'install' ? 'Install' : 'Roll back'}</Button></>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </Card>;
}
