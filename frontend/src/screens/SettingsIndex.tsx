import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, TextField } from '../ui/primitives';
import { SETTINGS_GROUPS, isBasicSettingsPath } from '../features/settings/directory';
import { SettingsPage } from '../features/settings/SettingsSurface';
import { useSettingsPresentation } from '../features/settings/presentation';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';

export function SettingsIndex() {
  const [query, setQuery] = useState('');
  const mode = useSettingsPresentation();
  const { user } = useStore(session);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const groups = SETTINGS_GROUPS.map(group => ({
    ...group,
    entries: group.entries.filter(entry => {
      const index = [entry.title, entry.description, entry.keywords, group.label].join(' ').toLowerCase();
      return !words.length ? (mode === 'advanced' || isBasicSettingsPath(entry.to)) : words.every(word => index.includes(word));
    }),
  })).filter(group => group.entries.length);
  const count = groups.reduce((total, group) => total + group.entries.length, 0);
  return <SettingsPage title="Settings" summary={mode === 'basic' ? 'The settings most people need. Switch to Advanced to see everything.' : 'All settings for your account, app and instance.'}>
    {user?.isAdmin === true ? <div className="ts-settings-directory-item">
      <Link className="ts-settings-directory-link" to="/admin">
        <span className="ts-settings-directory-icon"><Icon name="shield" size={19} /></span>
        <span className="ts-settings-directory-copy"><strong>Administration</strong><span>Open your instance and moderation tools.</span></span>
        <Icon name="chevron-right" size={16} />
      </Link>
    </div> : null}
    <div className="ts-settings-search">
      <TextField label="Find a setting" id="settings-filter" type="search" value={query} maxLength={100}
        placeholder="Search password, notifications, themes…" onChange={event => setQuery(event.currentTarget.value)} />
      {words.length ? <p role="status">{count === 0 ? 'No matching settings.' : count === 1 ? '1 matching section.' : count + ' matching sections.'}</p> : null}
      {words.length && !count ? <Button tone="quiet" onClick={() => { setQuery(''); document.getElementById('settings-filter')?.focus(); }}>Clear search</Button> : null}
    </div>
    {count ? <ul role="list" aria-label="Settings directory" className="ts-settings-directory">
      {groups.flatMap(group => [
        <li key={group.label} role="presentation" className="ts-settings-directory-label">{group.label}</li>,
        ...group.entries.map(entry => <li className="ts-settings-directory-item" key={entry.to}>
          <Link className="ts-settings-directory-link" to={entry.to}>
            <span className="ts-settings-directory-icon"><Icon name={entry.icon} size={19} /></span>
            <span className="ts-settings-directory-copy"><strong>{entry.title}</strong><span>{entry.description}</span></span>
            <Icon name="chevron-right" size={16} />
          </Link>
        </li>),
      ])}
    </ul> : null}
  </SettingsPage>;
}
