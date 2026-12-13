import { useState, type FormEvent } from 'react';
import { PagesApi } from '../../platform/pagesApi';
import { Button, Card, Notice } from '../../ui/primitives';
import './profile-badges.css';

// These badge labels describe interests, not authority. Keep the IDs in
// sync with the instance's curated validation policy.
const PALETTE = [
  { id: 'builder', label: 'Builder', glyph: '◫' },
  { id: 'artist', label: 'Artist', glyph: '✦' },
  { id: 'music', label: 'Music', glyph: '♫' },
  { id: 'gaming', label: 'Gaming', glyph: '✚' },
  { id: 'reader', label: 'Reader', glyph: '▤' },
  { id: 'explorer', label: 'Explorer', glyph: '◈' },
] as const;
const MAX = 3;

const readSelection = (input?: string[]) => Array.isArray(input)
  ? Array.from(new Set(input.filter(id => PALETTE.some(badge => badge.id === id)))).slice(0, MAX)
  : [];

export function ProfileBadges({values, label = 'Interest badges'}: {values?: string[]; label?: string}) {
  const selected = readSelection(values);
  if (!selected.length) return null;
  return <ul className="tp-profile-badges" aria-label={label} role="list">
    {selected.map(id => {
      const match = PALETTE.find(badge => badge.id === id)!;
      return <li className="tp-profile-badge" key={id}><span aria-hidden="true">{match.glyph}</span>{match.label}</li>;
    })}
  </ul>;
}

export function ProfileBadgeEditor({initial}: {initial?: string[]}) {
  const [selected, setSelected] = useState(() => readSelection(initial));
  const [saved, setSaved] = useState(() => readSelection(initial));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ good: boolean; message: string } | null>(null);
  const dirty = saved.join(',') !== selected.join(',');

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    setBusy(true); setNotice(null);
    try {
      const updated = await PagesApi.updateProfile({ profileBadges: selected });
      if (!Array.isArray(updated.profileBadges)) throw new Error('This instance does not report profile badge support.');
      const confirmed = readSelection(updated.profileBadges);
      setSelected(confirmed); setSaved(confirmed);
      setNotice({good: true, message: 'Profile badges saved.'});
    } catch (error) {
      setNotice({good: false, message: error instanceof Error ? error.message : 'Profile badges could not be saved.'});
    } finally { setBusy(false); }
  }

  return <Card title="Interest badges">
    <form className="tp-stack" onSubmit={(event) => void save(event)}>
      <fieldset className="tp-profile-badge-picker" aria-describedby="tp-badge-hint tp-badge-count">
        <legend>Choose up to {MAX}</legend>
        <p id="tp-badge-hint" className="tp-meta">Optional badges show what you’re into. They follow your global profile visibility, including in communities.</p>
        <div className="tp-profile-badge-options">
          {PALETTE.map(({id, label, glyph}) => {
            const checked = selected.includes(id);
            return <label className="tp-profile-badge tp-profile-badge-option" key={id} data-selected={checked}>
              <input type="checkbox" checked={checked} disabled={busy || (!checked && selected.length >= MAX)}
                onChange={(event) => {
                  const next = event.currentTarget.checked;
                  setNotice(null);
                  setSelected(current => {
                    if (!next) return current.filter(value => value !== id);
                    return current.includes(id) || current.length >= MAX ? current : [...current, id];
                  });
                }} />
              <span aria-hidden="true">{glyph}</span>{label}
            </label>;
          })}
        </div>
        <p className="tp-meta" id="tp-badge-count" aria-live="polite">{selected.length} of {MAX} selected</p>
      </fieldset>
      <div className="tp-actions">
        <Button type="submit" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save badges'}</Button>
        {selected.length ? <Button tone="quiet" disabled={busy} onClick={() => {setSelected([]);setNotice(null);}}>Clear badges</Button> : null}
      </div>
      {notice ? <Notice tone={notice.good ? 'good' : 'bad'}>{notice.message}</Notice> : null}
    </form>
  </Card>;
}
