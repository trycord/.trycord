// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { LinkedText, MessageEmbeds, messageEmbeds } from '../../src/features/messages/Embeds';
import { previewPreference } from '../../src/features/messages/Composer';
import type { DmMessage } from '../../src/platform/api';

afterEach(cleanup);

const base: DmMessage = {
  id: 'm1',
  content: 'Read https://example.com/launch/#install.',
  embeds: [{
    url: 'https://example.com/launch', status: 'ok',
    title: 'Release notes', siteName: 'Example Docs', description: '<i>Text only</i>',
    imageUrl: 'https://example.com/cover.png',
  }],
};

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

  it('offers video links with no embedded player or automatic media request', () => {
    const view = render(<MessageEmbeds message={{
      ...base, embeds: [{ ...base.embeds![0]!, videoUrl: 'https://example.com/clip.mp4' }],
    }} />);
    expect(view.getByRole('link', { name: 'Open video on example.com' })).toBeTruthy();
    expect(view.container.querySelector('iframe,video,img')).toBeNull();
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
