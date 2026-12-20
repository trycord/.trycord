// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { LinkedText, MessageEmbeds, messageEmbeds } from '../../src/features/messages/Embeds';
import { previewPreference } from '../../src/features/messages/Composer';
import type { DmMessage } from '../../src/platform/api';

afterEach(cleanup);

const base = {
  id: 'm1',
  content: 'Read https://example.com/launch/#install.',
  embeds: [{
    url: 'https://example.com/launch', status: 'ok',
    title: 'Release notes', siteName: 'Example Docs', description: '<i>Text only</i>',
    imageUrl: 'https://example.com/cover.png',
  }],
} satisfies DmMessage;

describe('link previews', () => {
  it('uses the normalized link in this message and hides unavailable, stale or unreadable cards', () => {
    expect(messageEmbeds(base)).toHaveLength(1);
    expect(messageEmbeds({ ...base, content: 'Edited the original link out.' })).toEqual([]);
    expect(messageEmbeds({ ...base, encrypted: true })).toEqual([]);
    expect(messageEmbeds({ ...base, unreadable: true })).toEqual([]);
    expect(messageEmbeds({ ...base, embeds: [{ ...base.embeds![0]!, status: 'unavailable' }] })).toEqual([]);
  });

  it('keeps metadata as text and loads a remote image only after an explicit reader click', () => {
    const view = render(<MessageEmbeds message={base} />);
    expect(view.getByText('<i>Text only</i>').tagName).toBe('P');
    expect(view.getByText('example.com')).toBeTruthy();
    expect(view.getByRole('link', { name: 'Release notes' }).getAttribute('rel')).toBe('noopener noreferrer');
    expect(view.queryByRole('img')).toBeNull();
    expect(view.container.querySelector('iframe, video, link')).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Load image from example.com' }));
    expect(view.getByRole('img').getAttribute('src')).toBe('https://example.com/cover.png');
    expect(view.getByRole('img').getAttribute('referrerpolicy')).toBe('no-referrer');
    fireEvent.error(view.getByRole('img'));
    expect(view.queryByRole('img')).toBeNull();
    expect(view.getByText(/Image unavailable/)).toBeTruthy();
  });

  it('loads an inline video on demand and keeps a fallback link', () => {
    const view = render(<MessageEmbeds message={{
      ...base, embeds: [{ ...base.embeds![0]!, videoUrl: 'https://example.com/clip.mp4' }],
    }} />);
    expect(view.getByRole('link', { name: 'Open video on example.com' })).toBeTruthy();
    expect(view.container.querySelector('iframe,video,img')).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Load video from example.com' }));
    const video = view.container.querySelector('video')!;
    expect(video.controls).toBe(true);
    expect(video.autoplay).toBe(false);
    expect(video.getAttribute('src')).toBe('https://example.com/clip.mp4');
    fireEvent.error(video);
    expect(view.getByRole('status').textContent).toMatch(/Video unavailable/);
    expect(view.getByRole('link', { name: 'Open video on example.com' })).toBeTruthy();
  });

  it('keeps animated GIFs off until requested and lets viewers stop them', () => {
    const view = render(<MessageEmbeds message={{
      ...base, embeds: [{ ...base.embeds![0]!, imageUrl: 'https://example.com/cat.gif?v=2' }],
    }} />);
    expect(view.queryByRole('img')).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Load GIF from example.com' }));
    expect(view.getByRole('img')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Stop GIF' }));
    expect(view.queryByRole('img')).toBeNull();
  });

  it('embeds a verified direct GIF directly and respects reduced motion', () => {
    const url = 'https://example.com/portrait.gif';
    const message = { ...base, content: url, embeds: [{ status: 'ok', url, imageUrl: url }] };
    const normal = render(<MessageEmbeds message={message} />);
    expect(normal.getByRole('img').getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(normal.queryByRole('article')).toBeNull();
    fireEvent.click(normal.getByRole('button', { name: 'Stop GIF' }));
    expect(normal.queryByRole('img')).toBeNull();
    normal.unmount();
    document.documentElement.dataset.visualMotion = 'reduced';
    try {
      const reduced = render(<MessageEmbeds message={message} />);
      expect(reduced.queryByRole('img')).toBeNull();
      fireEvent.click(reduced.getByRole('button', { name: 'Play GIF' }));
      expect(reduced.getByRole('img')).toBeTruthy();
    } finally { delete document.documentElement.dataset.visualMotion; }
  });

  it('leaves unsafe schemes and credentials inert and keeps punctuation outside safe links', () => {
    const view = render(<LinkedText text={'https://example.com/link. javascript:console.log https://user@example.com/secret'} />);
    expect(view.getAllByRole('link')).toHaveLength(1);
    expect(view.getByRole('link', { name: 'https://example.com/link' }).getAttribute('href')).toBe('https://example.com/link');
    expect(view.container.textContent).toContain('https://example.com/link.');
  });

  it('forwards opt-out only on the prepared text body and never modifies sealed envelopes', () => {
    expect(previewPreference({ content: 'https://example.com/', replyToId: 'root' }, true))
      .toEqual({ content: 'https://example.com/', replyToId: 'root', suppressEmbeds: true });
    const envelope = { envelopes: [{ ciphertext: 'sealed' }], replyToId: 'root' };
    expect(previewPreference(envelope, true)).toBe(envelope);
  });
});

describe('structured bot cards', () => {
  const authored: DmMessage = {
    id: 'authored', authorIsBot: true, content: '', embeds: [
      { kind: 'bot-card', title: '<em>Status</em>', description: 'Read https://example.test/a.gif',
        fields: [{ name: 'Health', value: 'All good' }] },
    ],
  };

  it('renders literal text from an embed-only bot message without making links or requests', () => {
    const view = render(<MessageEmbeds message={authored} />);
    const card = view.getByRole('article', { name: 'Bot card' });
    expect(card.textContent).toContain('<em>Status</em>');
    expect(card.textContent).toContain('Read https://example.test/a.gif');
    expect(card.textContent).toContain('HealthAll good');
    expect(card.querySelector('a,img,video,iframe,em')).toBeNull();
  });

  it('fails closed for encrypted, unreadable and non-bot messages', () => {
    for (const patch of [{ encrypted: true }, { unreadable: true }, { authorIsBot: false }]) {
      const view = render(<MessageEmbeds message={{ ...authored, ...patch }} />);
      expect(view.queryByRole('article', { name: 'Bot card' })).toBeNull();
      view.unmount();
    }
  });

  it('does not replace verified previews when bot text carries a link too', () => {
    const view = render(<MessageEmbeds message={{ ...authored, ...base, embeds: [...authored.embeds!, ...base.embeds] }} />);
    expect(view.getByRole('article', { name: 'Bot card' })).toBeTruthy();
    expect(view.getByRole('article', { name: 'Link preview' })).toBeTruthy();
  });
});
