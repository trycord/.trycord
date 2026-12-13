import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { communityMediaApi, type CommunityEmoji } from '../../platform/communityMediaApi';
import { mediaUrl } from '../../platform/legacy';
import { Dialog } from '../../ui/overlays';

const empty: CommunityEmoji[] = [];
const context = createContext<CommunityEmoji[]>(empty);
const shortcode = /:([a-z0-9_]{2,30}):/gi;

export function CommunityEmojiProvider({ serverId, children }: { serverId: string; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<{ serverId: string; values: CommunityEmoji[] } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      void communityMediaApi.emojis(serverId, controller.signal).then(values => {
        if (!controller.signal.aborted) setSnapshot({ serverId, values: values.filter(row => row.serverId === serverId) });
      }).catch(() => {
        // The text shortcodes remain readable if the list is unavailable.
        if (!controller.signal.aborted) setSnapshot(null);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.removeEventListener('focus', refresh); };
  }, [serverId]);
  return <context.Provider value={snapshot?.serverId === serverId ? snapshot.values : empty}>{children}</context.Provider>;
}

export function useCommunityEmojis() { return useContext(context); }

export function EmojiImage({ emoji }: { emoji: CommunityEmoji }) {
  const name = ':' + emoji.name + ':';
  const [source, setSource] = useState<{ address: string; image: string } | null>(null);
  useEffect(() => {
    let current = true;
    if (/^\/api\/servers\/media\/sv-[A-Za-z0-9-]+$/.test(emoji.url)) {
      void mediaUrl(emoji.url).then(image => {
        if (current && image) setSource({ address: emoji.url, image });
      }).catch(() => {});
    }
    return () => { current = false; };
  }, [emoji.url]);
  return source?.address === emoji.url
    ? <img className="tb-community-emoji" src={source.image} alt={name} title={name} width={22} height={22}
      loading="lazy" decoding="async" onError={() => setSource(null)} />
    : <>{name}</>;
}

export function EmojiText({ text }: { text: string }) {
  const rows = useCommunityEmojis();
  const byName = useMemo(() => new Map(rows.map(emoji => [emoji.name, emoji])), [rows]);
  if (!byName.size) return <>{text}</>;
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(shortcode)) {
    const emoji = byName.get((match[1] || '').toLowerCase());
    if (!emoji) continue;
    if (match.index > end) nodes.push(text.slice(end, match.index));
    nodes.push(<EmojiImage key={match.index} emoji={emoji} />);
    end = match.index + match[0].length;
  }
  if (end < text.length) nodes.push(text.slice(end));
  return <Fragment>{nodes}</Fragment>;
}

export function CommunityEmojiPicker({ onPick, onClose, reaction }: {
  onPick: (text: string) => void; onClose: () => void; reaction?: boolean;
}) {
  const rows = useCommunityEmojis();
  const [query, setQuery] = useState('');
  const needle = query.trim().replace(/^:|:$/g, '').toLowerCase();
  const filtered = rows.filter(emoji => emoji.name.includes(needle));
  return <Dialog open title={reaction ? 'Choose a community reaction' : 'Choose a community emoji'} onClose={onClose}>
    <div className="tb-stack">
      <label className="ui-field">Search community emojis
        <input type="search" className="ui-input" value={query} onChange={event => setQuery(event.currentTarget.value)} />
      </label>
      {filtered.length ? <div className="tb-emoji-grid">
        {filtered.map(emoji => <button key={emoji.id} type="button" className="tb-tool tb-emoji-tile"
          aria-label={':' + emoji.name + ':'} title={':' + emoji.name + ':'}
          onClick={() => onPick(':' + emoji.name + ':')}><EmojiImage emoji={emoji} /></button>)}
      </div> : <p className="tb-muted">No matching community emojis.</p>}
    </div>
  </Dialog>;
}
