import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, Card, TextField } from '../ui/primitives';

const PORTED = [
  { to: '/settings/profile', title: 'Profile', text: 'Change your name, status, bio and profile images.' },
  {
    to: '/settings/security',
    title: 'Security',
    text: 'Change your password and manage signed-in devices.',
  },
  { to: '/settings/encryption', title: 'Encryption', text: 'Registered devices, safety numbers and encrypted key recovery.' },
  { to: '/settings/extensions', title: 'Extensions', text: 'Review packages, permissions and workflow runs.' },
  { to: '/settings/themes', title: 'Theme tools', text: 'Build, import and export a personal colour palette.' },
  {
    to: '/settings/privacy',
    title: 'Privacy',
    text: 'Who can reach you, blocked people, your reports and appeals, and a copy of your data.',
  },
  {
    to: '/settings/notifications',
    title: 'Notifications',
    text: 'Do not disturb, quiet hours, community overrides and muted channels.',
  },
  {
    to: '/settings/appearance',
    title: 'Appearance',
    text: 'Theme and how much air the interface carries.',
  },
  {
    to: '/settings/language',
    title: 'Language',
    text: 'The words and formats this instance gives you.',
  },
  {
    to: '/settings/backend',
    title: 'Connection',
    text: 'Which backend this client speaks to, and whether it answers.',
  },
  {
    to: '/settings/updates',
    title: 'Updates',
    text: 'What is running, and where updates come from.',
  },
] as const;

const keywords: Record<string, string> = {
  '/settings/profile': 'bio nickname avatar banner status presence',
  '/settings/security': 'password authenticator mfa 2fa two step session recovery codes devices',
  '/settings/encryption': 'e2ee end to end key backup devices',
  '/settings/privacy': 'delete export block appeal visibility data',
  '/settings/notifications': 'mute mention alerts quiet hours',
  '/settings/appearance': 'font scale contrast dark light motion color colour density',
  '/settings/themes': 'palette custom css import export colours',
  '/settings/backend': 'instance server address self hosted',
  '/settings/updates': 'windows releases desktop app version',
};

export function SettingsIndex() {
  const [query, setQuery] = useState('');
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const visible = PORTED.filter(entry => {
    const index = [entry.title, entry.text, keywords[entry.to]].filter(Boolean).join(' ').toLowerCase();
    return words.every(word => index.includes(word));
  });
  return (
    <main className="tb-page tb-settings-index">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Settings</h1>
          <p className="tb-lede">Your account, and how this client behaves.</p>
        </div>
      </header>

      <Card title="Sections">
        <div className="tb-stack">
          <TextField label="Find a setting" id="settings-filter" type="search" value={query} maxLength={100}
            placeholder="Try password, notifications, or theme" onChange={(event) => setQuery(event.currentTarget.value)} />
          {words.length ? <p className="tb-muted" role="status">{visible.length === 0 ? 'No matching settings.' : visible.length === 1 ? '1 matching section.' : visible.length + ' matching sections.'}</p> : null}
          {words.length && visible.length === 0 ? <div><Button tone="quiet" onClick={() => setQuery('')}>Clear search</Button></div> : null}
          {visible.length ? <ul className="tb-list tb-setting-tiles">
          {visible.map((entry) => (
            <li key={entry.to}>
              <Link className="tb-setting-tile" to={entry.to}>
                <span className="tb-setting-tile-copy">
                  <span className="tb-setting-tile-title">{entry.title}</span>
                  <span className="tb-setting-tile-description">{entry.text}</span>
                </span>
                <Icon name="chevron-right" size={17} />
              </Link>
            </li>
          ))}
          </ul> : null}
        </div>
      </Card>
    </main>
  );
}
