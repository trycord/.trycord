import { useEffect, useState } from 'react';
import { ApiError, type ChannelRow, type ChannelTree, type ChannelVoiceOccupant } from '../../platform/api';
import { loadChannels } from '../../platform/channels';
import { mediaUrl, voiceSession } from '../../platform/legacy';
import { Icon } from '../../ui/Icon';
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

function Occupant({ person }: { person: ChannelVoiceOccupant }) {
  const name = person.displayName || person.username || 'Member';
  const [avatar, setAvatar] = useState<{ path: string; url: string } | null>(null);
  const path = person.avatarUrl;
  useEffect(() => {
    if (!path) return;
    let active = true;
    void mediaUrl(path).then(url => {
      if (active && url) setAvatar({ path, url });
    }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return <li className="tb-channel-occupant">
    <span className="tb-channel-occupant-avatar" aria-hidden="true">
      {avatar && avatar.path === path
        ? <img src={avatar.url} alt="" width="20" height="20" loading="lazy" onError={() => setAvatar(null)} />
        : Array.from(name)[0]?.toUpperCase()}
    </span>
    <span className="tb-channel-occupant-name" title={name}>{name}</span>
    {person.deafened ? <span role="img" aria-label="Deafened" title="Deafened"><Icon name="headphones-off" size={13} /></span>
      : person.muted ? <span role="img" aria-label="Muted" title="Muted"><Icon name="mic-off" size={13} /></span> : null}
  </li>;
}

export function ChannelOccupants({ channel }: { channel: ChannelRow }) {
  if (channel.type !== 'voice' && channel.type !== 'stage') return null;
  const people = channel.participants;
  if (!Array.isArray(people) || !people.length) return null;
  return <ul className="tb-channel-occupants" role="list" aria-label={'People in ' + channel.name}>
    {people.map(person => <Occupant key={person.userId} person={person} />)}
  </ul>;
}
