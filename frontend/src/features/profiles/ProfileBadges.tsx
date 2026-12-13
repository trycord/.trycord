import { useState, type FormEvent } from 'react';
import { PagesApi } from '../../platform/pagesApi';
import { Button, Notice } from '../../ui/primitives';
import './profile-badges.css';

// Interest tags are chosen by the profile owner, not awarded by the server. Keep the IDs in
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
  ? Array.from(new Set(input.filter(id => PALETTE.some(tag => tag.id === id)))).slice(0, MAX)
  : [];

export function ProfileTags({values, label = 'Interest tags'}: {values?: string[]; label?: string}) {
  const selected = readSelection(values);
  if (!selected.length) return null;
  return <ul className="tp-profile-badges" aria-label={label} role="list">
    {selected.map(id => {
      const match = PALETTE.find(tag => tag.id === id)!;
      return <li className="tp-profile-badge" key={id}><span aria-hidden="true">{match.glyph}</span>{match.label}</li>;
    })}
  </ul>;
}

export function ProfileTagEditor({initial, legacy = false}: {initial?: string[]; legacy?: boolean}) {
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
      const updated = await PagesApi.updateProfile(legacy ? { profileBadges: selected } : { profileTags: selected });
      const confirmedTags = updated.profileTags ?? updated.profileBadges;
      if (!Array.isArray(confirmedTags)) throw new Error('This instance does not report profile tag support.');
      const confirmed = readSelection(confirmedTags);
      setSelected(confirmed); setSaved(confirmed);
      setNotice({good: true, message: 'Interest tags saved.'});
    } catch (error) {
      setNotice({good: false, message: error instanceof Error ? error.message : 'Interest tags could not be saved.'});
    } finally { setBusy(false); }
  }

  return <div>
    <form className="tp-stack" onSubmit={(event) => void save(event)}>
      <fieldset className="tp-profile-badge-picker" aria-describedby="tp-badge-hint tp-badge-count">
        <legend>Choose up to {MAX}</legend>
        <p id="tp-badge-hint" className="tp-meta">Choose what you’re into. These tags are self-selected, not earned badges, and follow your global profile visibility.</p>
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
        <Button type="submit" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save tags'}</Button>
        {selected.length ? <Button tone="quiet" disabled={busy} onClick={() => {setSelected([]);setNotice(null);}}>Clear tags</Button> : null}
      </div>
      {notice ? <Notice tone={notice.good ? 'good' : 'bad'}>{notice.message}</Notice> : null}
    </form>
  </div>;
}

const EARNED = { 'one-year': 'One year on this instance' } as const;

export function EarnedProfileBadges({ values }: { values?: string[] }) {
  const earned = Object.entries(EARNED).filter(([id]) => values?.includes(id));
  if (!earned.length) return null;
  return <ul className="tp-profile-earned" aria-label="Earned badges" role="list">
    {earned.map(([id, label]) => <li className="tp-profile-earned-badge" key={id}>
      <span aria-hidden="true">✦</span>{label}
    </li>)}
  </ul>;
}
