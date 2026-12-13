// Settings, as an index of what the rebuild answers and what it does not.
//
// A section is listed as a link only when its screen is ported. The rest are
// named so a reader knows where they still are (the current client) instead
// of meeting a dead entry.

import { Link } from '../ui/Link';
import { Card } from '../ui/primitives';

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

export function SettingsIndex() {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Settings</h1>
          <p className="tb-lede">Your account, and how this client behaves.</p>
        </div>
      </header>

      <Card title="Sections">
        <ul className="tb-list">
          {PORTED.map((entry) => (
            <li key={entry.to} className="tb-list-row">
              <span className="tb-list-main">
                <Link className="tb-list-title tb-list-link" to={entry.to}>{entry.title}</Link>
                <span className="tb-list-sub">{entry.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
