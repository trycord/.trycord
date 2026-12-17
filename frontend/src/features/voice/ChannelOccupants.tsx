import { lazy, Suspense, useCallback, useContext, useEffect, useId, useState, useSyncExternalStore } from 'react';
import { ApiError, type ChannelRow, type ChannelTree, type ChannelVoiceOccupant } from '../../platform/api';
import { loadChannels } from '../../platform/channels';
import { mediaUrl, voiceSession } from '../../platform/legacy';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/overlays';
import { keyboardContext, useContextHold, type ContextAnchor } from '../../ui/contextTrigger';
import { navigate } from '../../platform/router';
import { ProfilePopupContext } from '../profiles/profilePopup';
import type { MemberActionMode } from '../members/ContextMemberManagement';

const MemberContextDialog = lazy(() => import('../members/ContextMemberManagement')
  .then(m => ({ default: m.ContextMemberManagement })));
type MemberActions = { serverId: string; viewerId?: string; owner?: boolean; permissions?: string[] };
import './channel-occupants.css';

const REFRESH_MS = 10_000;

export function observeChannelOccupants(serverId: string, render: (tree: ChannelTree) => void): () => void {
  let stopped = false;
  let running = false;
  const refresh = async () => {
    if (stopped || running || document.visibilityState === 'hidden') return;
    running = true;
    try {
      const tree = await loadChannels(serverId, true);
      if (!stopped) render(tree);
    } catch (error) {
      if (!stopped && error instanceof ApiError && [401, 403, 404].includes(error.status)) render({});
    } finally { running = false; }
  };
  const voiceKey = () => {
    const seat = voiceSession.current();
    return seat.joined ? JSON.stringify([seat.channel?.id, seat.muted, seat.deafened]) : '';
  };
  let lastVoiceKey = voiceKey();
  const unsubscribe = voiceSession.subscribe(() => {
    const key = voiceKey();
    if (key !== lastVoiceKey) {
      lastVoiceKey = key;
      void refresh();
    }
  });
  const timer = window.setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  return () => {
    stopped = true;
    unsubscribe();
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('focus', refresh);
  };
}

function Occupant({ person, actions, speaking }: {
  person: ChannelVoiceOccupant; actions?: MemberActions; speaking: boolean;
}) {
  const speechLabel = useId();
  const openProfile = useContext(ProfilePopupContext);
  const name = person.displayName || person.username || 'Member';
  const [avatar, setAvatar] = useState<{ path: string; url: string } | null>(null);
  const [menu, setMenu] = useState<ContextAnchor | null>(null);
  const [manage, setManage] = useState<MemberActionMode | null>(null);
  const hold = useContextHold(setMenu);
  const path = person.avatarUrl;
  const grant = (permission: string) => !!(actions?.owner || actions?.permissions?.includes('*') || actions?.permissions?.includes(permission));
  useEffect(() => {
    if (!path) return;
    let active = true;
    void mediaUrl(path).then(url => {
      if (active && url) setAvatar({ path, url });
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  const face = <>
    <span className="tb-channel-occupant-avatar" aria-hidden="true">
      {avatar && avatar.path === path
        ? <img src={avatar.url} alt="" width="20" height="20" loading="lazy" onError={() => setAvatar(null)} />
        : Array.from(name)[0]?.toUpperCase()}
    </span>
    <span className="tb-channel-occupant-name" title={name}>{name}</span>
    {speaking ? <span id={speechLabel} className="tb-channel-speaking" role="img" aria-label="Speaking" title="Speaking">
      <Icon name="volume" size={13} />
    </span> : null}
    {!speaking && person.deafened ? <span role="img" aria-label="Deafened" title="Deafened"><Icon name="headphones-off" size={13} /></span>
      : !speaking && person.muted ? <span role="img" aria-label="Muted" title="Muted"><Icon name="mic-off" size={13} /></span> : null}
  </>;
  return <li className="tb-channel-occupant" data-speaking={speaking ? 'true' : undefined}>
    {actions ? <button type="button" className="tb-channel-occupant-actions"
      aria-label={'Actions for ' + name} aria-describedby={speaking ? speechLabel : undefined} aria-haspopup="menu" aria-expanded={!!menu} {...hold.handlers}
      onKeyDown={event => keyboardContext(event, setMenu)}
      onContextMenu={event => {
        event.preventDefault();
        event.stopPropagation();
        if (!hold.triggered()) setMenu({ origin: event.currentTarget, x: event.clientX, y: event.clientY });
      }}
      onClick={event => {
        if (hold.triggered() && event.detail !== 0) { hold.reset(); return; }
        const rect = event.currentTarget.getBoundingClientRect();
        setMenu({ origin: event.currentTarget, x: rect.left, y: rect.bottom });
      }}>{face}</button> : face}
    {menu && actions ? <Menu label={'Actions for ' + name} x={menu.x} y={menu.y} returnFocus={menu.origin}
      onClose={() => setMenu(null)} items={[
        { label: 'View profile', icon: <Icon name="user" />, onSelect: () => {
          if (openProfile) { menu.origin.focus({ preventScroll: true }); openProfile(person.userId); }
          else navigate('/users/' + encodeURIComponent(person.userId));
        } },
        ...(grant('MANAGE_ROLES') ? [{ label: 'Roles…', icon: <Icon name="shield" />, onSelect: () => setManage('roles') }] : []),
        ...(person.userId !== actions.viewerId && ['KICK_MEMBERS', 'BAN_MEMBERS', 'MANAGE_REPORTS', 'MANAGE_ROLES'].some(grant)
          ? [{ label: 'Manage member…', icon: <Icon name="settings" />, onSelect: () => setManage('manage') }] : []),
      ]} /> : null}
    {manage && actions ? <Suspense fallback={<span className="tb-muted" role="status">Opening member actions…</span>}>
      <MemberContextDialog serverId={actions.serverId} mode={manage} onClose={() => setManage(null)}
        target={{ id: person.userId, username: person.username, label: name }} />
    </Suspense> : null}
  </li>;
}

const subscribeVoice = (listener: () => void) => voiceSession.subscribe(listener) || (() => {});
const idle = () => '';

function RoomOccupants({ channel, actions, people }: {
  channel: ChannelRow; actions?: MemberActions; people: ChannelVoiceOccupant[];
}) {
  const snapshot = useCallback(() => {
    const seat = voiceSession.current();
    // Only the joined client observes audio energy. Roster metadata, a mute
    // flag or membership elsewhere cannot provide a truthful speaking state.
    if (!seat?.joined || seat.deafened || seat.channel?.id !== channel.id) return '';
    return JSON.stringify((seat.participants || []).filter(peer => peer.userId && peer.speaking === true && !peer.muted)
      .map(peer => String(peer.userId)).sort());
  }, [channel.id]);
  const active = useSyncExternalStore(subscribeVoice, snapshot, idle);
  const speakers = new Set<string>(active ? JSON.parse(active) : []);
  return <ul className="tb-channel-occupants" role="list" aria-label={'People in ' + channel.name}>
    {people.map(person => <Occupant key={person.userId} person={person} actions={actions}
      speaking={speakers.has(String(person.userId))} />)}
  </ul>;
}

export function ChannelOccupants({ channel, actions }: { channel: ChannelRow; actions?: MemberActions }) {
  if (channel.type !== 'voice' && channel.type !== 'stage') return null;
  const people = channel.participants;
  if (!Array.isArray(people) || !people.length) return null;
  return <RoomOccupants channel={channel} actions={actions} people={people} />;
}
