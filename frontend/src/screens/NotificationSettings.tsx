import { AdvancedSettings, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
// Muted channels are stored by ID; display names come from channel-tree data.

import { useEffect, useRef, useState } from 'react';

import {
  Api, type ChannelTree, type NotificationPrefsAnswer, type ServerSummary, type Wellbeing,
} from '../platform/api';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/overlays';
import { Button, Notice, Switch } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

const CATEGORIES: ReadonlyArray<readonly [string, string]> = [
  ['dm', 'Direct messages'],
  ['mention', 'Mentions'],
  ['friend', 'Friends'],
  ['group', 'Group conversations'],
  ['community', 'Community'],
  ['moderation', 'Moderation'],
  ['announcement', 'Announcements'],
];

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function categoryLabel(key: string): string {
  return CATEGORIES.find(([name]) => name === key)?.[1] || key;
}

// -- do not disturb and quiet hours ----------------------------------------------

function PeaceCard() {
  const [wellbeing, setWellbeing] = useState<Wellbeing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    Api.wellbeing()
      .then((value) => { if (live) setWellbeing(value || {}); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  async function patch(body: Partial<Wellbeing>, done: string): Promise<void> {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const answer = await Api.setWellbeing(body);
      setWellbeing((previous) => ({ ...(previous || {}), ...answer }));
      setNote(done);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const start = Math.floor(Number(wellbeing?.quietStart || 0) / 60);
  const end = Math.floor(Number(wellbeing?.quietEnd || 0) / 60);

  return (
    <SettingsPanel id="quiet" title="Quiet hours and Do Not Disturb">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {note ? <Notice tone="good">{note}</Notice> : null}
      {wellbeing === null ? (
        <p className="tb-muted" role="status">Reading your quiet hours…</p>
      ) : (
        <div className="tb-stack">
          <div className="tb-inline ts-notification-switch-row">
            <span>Do not disturb</span>
            <Switch
              checked={!!wellbeing.dndEnabled}
              label="Do not disturb"
              disabled={busy}
              onChange={(on) => void patch({ dndEnabled: on }, on ? 'Do not disturb is on.' : 'Do not disturb is off.')}
            />
          </div>
          <p className="tb-muted">The badge goes dark and nothing arrives pinging.</p>
          <div className="tb-inline ts-notification-time-row">
            <label className="tb-inline-field">
              <span className="ui-field-label">Quiet hours begin</span>
              <select
                className="ui-input"
                aria-label="When quiet hours begin"
                value={String(start)}
                onChange={(event) => setWellbeing((previous) => ({
                  ...(previous || {}), quietStart: Number(event.target.value) * 60,
                }))}
              >
                {HOURS.map((hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
            <label className="tb-inline-field">
              <span className="ui-field-label">Quiet hours end</span>
              <select
                className="ui-input"
                aria-label="When quiet hours end"
                value={String(end)}
                onChange={(event) => setWellbeing((previous) => ({
                  ...(previous || {}), quietEnd: Number(event.target.value) * 60,
                }))}
              >
                {HOURS.map((hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
                ))}
              </select>
            </label>
          </div>
          <div className="tb-form-actions">
            <Button
              disabled={busy}
              onClick={() => void patch(
                { quietHoursOn: true, quietStart: start * 60, quietEnd: end * 60 },
                'The quiet hours are set.',
              )}
            >
              Save quiet hours
            </Button>
          </div>
        </div>
      )}
    </SettingsPanel>
  );
}

// -- per-community overrides ------------------------------------------------------

function CommunityCard() {
  const [servers, setServers] = useState<ServerSummary[] | null>(null);
  const [serverId, setServerId] = useState('');
  const [prefs, setPrefs] = useState<Record<string, boolean> | null>(null);
  const [categories, setCategories] = useState<string[]>(CATEGORIES.map(([key]) => key));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Api.servers()
      .then((rows) => {
        if (!live) return;
        const list = Array.isArray(rows) ? rows : [];
        setServers(list);
        if (list[0]) setServerId(list[0].id);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!serverId) { setPrefs({}); return; }
    let live = true;
    setPrefs(null);
    setError(null);
    Api.notificationPrefs(serverId)
      .then((answer: NotificationPrefsAnswer) => {
        if (!live) return;
        setPrefs(answer?.server || answer?.global || {});
        if (Array.isArray(answer?.categories)) setCategories(answer.categories);
      })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, [serverId]);

  async function toggle(key: string, value: boolean): Promise<void> {
    if (!serverId) return;
    try {
      await Api.setNotificationPrefs({ [key]: value, serverId });
      setPrefs((previous) => ({ ...(previous || {}), [key]: value }));
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <SettingsPanel id="communities" title="Community notifications">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {servers === null ? (
        <p className="tb-muted" role="status">Reading your communities…</p>
      ) : servers.length === 0 ? (
        <p className="tb-muted">Join a community to set preferences for it.</p>
      ) : (
        <div className="tb-stack">
          <label className="ui-field">
            <span className="ui-field-label">Community</span>
            <select
              className="ui-input"
              aria-label="Community"
              value={serverId}
              onChange={(event) => setServerId(event.target.value)}
            >
              {servers.map((server) => (
                <option key={server.id} value={server.id}>{server.name}</option>
              ))}
            </select>
          </label>
          <p className="tb-muted">Anything you leave alone follows your overall preferences.</p>
          {prefs === null ? (
            <p className="tb-muted" role="status">Reading this community's preferences…</p>
          ) : (
            <ul className="tb-list">
              {categories.map((key) => (
                <li key={key} className="tb-list-row">
                  <span className="tb-list-main">
                    <span className="tb-list-title">{categoryLabel(key)}</span>
                  </span>
                  <Switch
                    checked={prefs[key] !== false}
                    label={categoryLabel(key) + ' in this community'}
                    onChange={(value) => void toggle(key, value)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </SettingsPanel>
  );
}

// -- muted channels --------------------------------------------------------------

// The channel trees read for mute labels. A mute is an id and the name lives
// in its community's tree; the cache belongs to the open page, so a channel
// made later is not hidden by an older tree.
async function channelLabels(
  serverIds: string[],
  cache: Map<string, ChannelTree>,
): Promise<Map<string, string>> {
  await Promise.allSettled(serverIds.map(async (id) => {
    if (cache.has(id)) return;
    cache.set(id, await Api.channels(id));
  }));
  const labels = new Map<string, string>();
  for (const tree of cache.values()) {
    for (const channel of tree?.channels || []) labels.set(channel.id, '#' + channel.name);
  }
  return labels;
}

function MutesCard() {
  const [muted, setMuted] = useState<string[] | null>(null);
  const [labels, setLabels] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; channelId: string } | null>(null);
  const treeCache = useRef(new Map<string, ChannelTree>());

  async function load(): Promise<void> {
    setError(null);
    try {
      const rows = await Api.mutes();
      const ids = Array.isArray(rows) ? rows : [];
      setMuted(ids);
      const servers = await Api.servers();
      setLabels(await channelLabels(
        (Array.isArray(servers) ? servers : []).map((server) => server.id),
        treeCache.current,
      ));
    } catch (e) {
      setError(message(e));
    }
  }

  useEffect(() => { void load(); }, []);

  async function unmute(channelId: string): Promise<void> {
    setBusy(channelId);
    try {
      await Api.unmuteChannel(channelId);
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsPanel id="muted" title="Muted channels">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {muted === null ? (
        <p className="tb-muted" role="status">Reading the muted channels…</p>
      ) : muted.length === 0 ? (
        <p className="tb-muted">Nothing muted. Right-click a channel to give it a rest.</p>
      ) : (
        <ul className="tb-list">
          {muted.map((channelId) => (
            <li
              key={channelId}
              // The same action as the visible button, on the row itself.
              className="tb-list-row"
              onContextMenu={(event) => {
                event.preventDefault();
                setMenuAt({ x: event.clientX, y: event.clientY, channelId });
              }}
            >
              <span className="tb-list-main">
                <span className="tb-list-title">{labels.get(channelId) || 'A muted channel'}</span>
              </span>
              <Button tone="quiet" onClick={() => void unmute(channelId)} disabled={busy === channelId}>
                {busy === channelId ? 'Unmuting…' : 'Unmute'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {menuAt ? (
        <Menu
          x={menuAt.x}
          y={menuAt.y}
          onClose={() => setMenuAt(null)}
          label={labels.get(menuAt.channelId) || 'Muted channel'}
          items={[{
            label: 'Unmute', icon: <Icon name="bell" />,
            onSelect: () => void unmute(menuAt.channelId),
          }]}
        />
      ) : null}
    </SettingsPanel>
  );
}

// -- the page ------------------------------------------------------------------

export function NotificationSettings() {
  return (
    <SettingsPage title="Notifications" summary="Choose what reaches you and when you want quiet." links={[{ id: 'quiet', name: 'Quiet hours' }, { id: 'communities', name: 'Communities' }, { id: 'muted', name: 'Muted channels' }]}>
      <PeaceCard />
      <AdvancedSettings title="Community notifications and muted channels"><CommunityCard /><MutesCard /></AdvancedSettings>
    </SettingsPage>
  );
}
