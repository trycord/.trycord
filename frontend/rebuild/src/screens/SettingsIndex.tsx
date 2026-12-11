// Settings, as an index of what the rebuild answers and what it does not.
//
// A section is listed as a link only when its screen is ported. The rest are
// named so a reader knows where they still are (the current client) instead
// of meeting a dead entry.

import { Link } from '../ui/Link';
import { Card } from '../ui/primitives';

const PORTED = [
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
] as const;

const STILL_CURRENT = [
  'Security', 'Encryption', 'Appearance', 'Language', 'The connection', 'The build',
] as const;

export function SettingsIndex() {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Preferences</p>
          <h1 className="tb-title">Settings</h1>
          <p className="tb-lede">What the rebuild answers so far, and what the current client still does.</p>
        </div>
      </header>

      <Card title="In the rebuild">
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

      <Card title="Still in the current client">
        <p className="tb-muted">{STILL_CURRENT.join(' · ')}</p>
      </Card>
    </main>
  );
}
