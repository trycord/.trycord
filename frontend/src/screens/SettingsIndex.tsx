import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, TextField } from '../ui/primitives';
import { SETTINGS_GROUPS, isBasicSettingsPath } from '../features/settings/directory';
import { SettingsPage } from '../features/settings/SettingsSurface';
import { useSettingsPresentation } from '../features/settings/presentation';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
import { useStore } from '../platform/useStore';

export function SettingsIndex() {
  const { user } = useStore(session);
  const owner = user?.id ?? null;
  const snapshotForViewer = () => {
    const saved = history.state?.settingsDirectory as { owner: string | null; query: string; top: number; selected: string } | undefined;
    return saved?.owner === owner ? saved : undefined;
  };
  const [query, setQuery] = useState(() => snapshotForViewer()?.query ?? '');
  const directory = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    function restore() {
      const snapshot = snapshotForViewer();
      if (!snapshot) return;
      setQuery(snapshot.query);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const area = directory.current;
        const stage = area?.closest('.tb-stage');
        if (stage) stage.scrollTop = snapshot.top;
        else if (snapshot.top) window.scrollTo(0, snapshot.top);
        if (window.matchMedia?.('(max-width: 600px)').matches) {
          Array.from(area?.querySelectorAll<HTMLAnchorElement>('[data-setting-row]') ?? [])
            .find(row => row.dataset.settingRow === snapshot.selected)?.focus({ preventScroll: true });
        }
      });
    }
    restore();
    // A quick Back can return before the lazy section replaces the mounted directory.
    window.addEventListener('popstate', restore);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', restore);
    };
  }, []);
  function open(event: MouseEvent<HTMLAnchorElement>, to: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const top = directory.current?.closest('.tb-stage')?.scrollTop ?? window.scrollY;
    history.replaceState({ ...history.state, settingsDirectory: { owner, query, top, selected: to } }, '');
    navigate(to);
    history.replaceState({ ...history.state, settingsFromDirectory: true }, '');
  }
  const mode = useSettingsPresentation();
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const groups = SETTINGS_GROUPS.map(group => ({
    ...group,
    entries: group.entries.filter(entry => {
      const index = [entry.title, entry.description, entry.keywords, group.label].join(' ').toLowerCase();
      return !words.length ? (mode === 'advanced' || isBasicSettingsPath(entry.to)) : words.every(word => index.includes(word));
    }),
  })).filter(group => group.entries.length);
  const admin = user?.isAdmin === true && (!words.length || words.every(word => 'administration admin instance moderation tools'.includes(word)));
  const count = groups.reduce((total, group) => total + group.entries.length, 0) + Number(admin);
  const row = (entry: { to: string; title: string; icon: string }) => <li className="ts-settings-directory-item" key={entry.to}>
    <Link className="ts-settings-directory-link" to={entry.to} data-setting-row={entry.to} onClick={event => open(event, entry.to)}>
      <span className="ts-settings-directory-icon"><Icon name={entry.icon} size={19} /></span>
      <strong>{entry.title}</strong>
      <Icon name="chevron-right" size={16} />
    </Link>
  </li>;
  return <SettingsPage title="Settings">
    <div className="ts-settings-index" ref={directory}>
      {user && !words.length ? <Link to="/settings/profile" className="ts-iphone-settings-account"
        onClick={event => open(event, '/settings/profile')}>
        <span className="ts-iphone-settings-account-mark" aria-hidden="true"><Icon name="users" size={23} /></span>
        <span className="ts-iphone-settings-account-name">
          <small>Your account</small><strong>{user.displayName || user.username}</strong><span>@{user.username} · Edit profile</span>
        </span>
        <Icon name="chevron-right" size={18} />
      </Link> : null}
      <div className="ts-settings-search">
        <TextField label="Find a setting" id="settings-filter" type="search" value={query} maxLength={100}
          placeholder="Search settings" onChange={event => setQuery(event.currentTarget.value)} />
        {words.length ? <p role="status">{count === 0 ? 'No matching settings.' : count === 1 ? '1 matching section.' : count + ' matching sections.'}</p> : null}
        {words.length && !count ? <Button tone="quiet" onClick={() => { setQuery(''); document.getElementById('settings-filter')?.focus(); }}>Clear search</Button> : null}
      </div>
      {count ? <div aria-label="Settings directory" className="ts-settings-directory">
        {SETTINGS_GROUPS.map(({ label }) => {
          const entries = groups.find(group => group.label === label)?.entries ?? [];
          const showAdmin = admin && label === 'Instance';
          if (!entries.length && !showAdmin) return null;
          return <section key={label}>
            <h2 className="ts-settings-directory-label">{label}</h2>
            <ul role="list" aria-label={label}>{entries.map(row)}
              {showAdmin ? row({ to: '/admin', title: 'Administration', icon: 'shield' }) : null}
            </ul>
          </section>;
        })}
      </div> : null}
    </div>
  </SettingsPage>;
}
