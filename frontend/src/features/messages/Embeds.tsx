import { useState, type ReactNode } from 'react';
import type { DmMessage, MessageEmbed } from '../../platform/api';
import { Icon } from '../../ui/Icon';

const LINK = /\bhttps?:\/\/[^\s<>"']+/gi;
const PUNCTUATION = /[.,;:!?)\]]+$/;

function externalUrl(text: unknown): URL | null {
  if (typeof text !== 'string' || text.length > 4096) return null;
  try {
    const url = new URL(text);
    return /^(https?):$/.test(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function normalized(address: URL): string {
  const url = new URL(address);
  url.hash = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.href;
}

function tokens(text: string) {
  return [...text.matchAll(LINK)].flatMap((match) => {
    const label = match[0].replace(PUNCTUATION, '');
    const address = externalUrl(label);
    return address ? [{ at: match.index, label, address }] : [];
  });
}

export function hasPreviewLink(text: string) { return tokens(text).length > 0; }

export function LinkedText({ text, renderPlain }: { text: string; renderPlain?: (segment: string) => ReactNode }) {
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const { at, label, address } of tokens(text)) {
    if (at > end) nodes.push(<span key={'text-' + end}>{renderPlain ? renderPlain(text.slice(end, at)) : text.slice(end, at)}</span>);
    nodes.push(<a key={at} className="tb-message-link" href={address.href} target="_blank" rel="noopener noreferrer">{label}</a>);
    end = at + label.length;
  }
  if (end < text.length) nodes.push(<span key={'text-' + end}>{renderPlain ? renderPlain(text.slice(end)) : text.slice(end)}</span>);
  return <>{nodes}</>;
}

// A stored card is useful only for a URL still in the displayed message.
// A delayed preview for an edited-away link is not a trusted destination.
export function messageEmbeds(message: DmMessage): MessageEmbed[] {
  if (message.encrypted || message.unreadable || !Array.isArray(message.embeds)) return [];
  const allowed = new Set(tokens(message.content || '').map(({ address }) => normalized(address)));
  const seen = new Set<string>();
  return message.embeds.filter((card) => {
    if (card?.status !== 'ok') return false;
    const url = externalUrl(card.url);
    if (!url) return false;
    const key = normalized(url);
    if (!allowed.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 3);
}
function copy(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function EmbedCard({ card }: { card: MessageEmbed }) {
  const url = externalUrl(card.url)!;
  const title = copy(card.title, 220) || url.hostname;
  const site = copy(card.siteName, 80);
  const description = copy(card.description, 300);
  const video = externalUrl(card.videoUrl);
  const image = externalUrl(card.imageUrl);
  // No favicon or remote asset loads merely because a channel was opened.
  // The backend already vets these URLs; the reader still decides whether
  // their browser should contact the HTTPS media host.
  const media = video?.protocol === 'https:' ? { kind: 'video', url: video } as const
    : image?.protocol === 'https:' ? { kind: 'image', url: image } as const : null;
  const animated = media?.kind === 'image' && /\.gif$/i.test(media.url.pathname);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <article className="tb-embed" aria-label="Link preview">
      <div className="tb-embed-top">
        <span className="tb-embed-glyph" aria-hidden="true"><Icon name="link" size={14} /></span>
        <span className="tb-embed-host">{url.hostname}</span>
        {site && site.toLowerCase() !== url.hostname.toLowerCase() ? <span className="tb-embed-site">{site}</span> : null}
      </div>
      <a className="tb-embed-title" href={url.href} target="_blank" rel="noopener noreferrer">
        {title}<Icon name="external" size={13} />
      </a>
      {description ? <p className="tb-embed-description">{description}</p> : null}
      {media?.kind === 'image' && loaded && !failed
        ? <img className="tb-embed-media" src={media.url.href} referrerPolicy="no-referrer" alt={title}
          loading="lazy" decoding="async" onError={() => setFailed(true)} />
        : null}
      {media?.kind === 'video' && loaded && !failed
        ? <video className="tb-embed-media" src={media.url.href} controls playsInline preload="metadata"
          aria-label={title} onError={() => setFailed(true)} />
        : null}
      {media && !failed
        ? <button className="tb-embed-action" type="button" aria-expanded={loaded} onClick={() => setLoaded(!loaded)}>
          {loaded ? (animated ? 'Stop GIF' : 'Hide ' + media.kind) : 'Load ' + (animated ? 'GIF' : media.kind) + ' from ' + media.url.hostname}
        </button>
        : null}
      {media?.kind === 'video' ? <a className="tb-embed-action" href={media.url.href}
        target="_blank" rel="noopener noreferrer">Open video on {media.url.hostname}</a> : null}
      {failed ? <span className="tb-muted" role="status">{media?.kind === 'video' ? 'Video' : 'Image'} unavailable. The original link still opens.</span> : null}
    </article>
  );
}

export function MessageEmbeds({ message }: { message: DmMessage }) {
  const cards = messageEmbeds(message);
  if (!cards.length) return null;
  return <div className="tb-embeds">{cards.map((card) => <EmbedCard key={card.url + '|' + card.imageUrl + '|' + card.videoUrl} card={card} />)}</div>;
}

export function PreviewOption({ disabled, checked, onChange }: {
  disabled?: boolean; checked: boolean; onChange: (value: boolean) => void;
}) {
  return <label className="tb-preview-option">
    <input type="checkbox" checked={checked} disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.checked)} />
    <span>Send without a link preview</span>
  </label>;
}
