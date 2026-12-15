// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

vi.mock('../../src/platform/legacy', () => ({
  encrypted: {
    readRow: async (row: unknown) => row,
    readRows: async (rows: unknown[]) => rows,
    send: async (_scope: string, payload: unknown, post: (value: unknown) => Promise<unknown>) => post(payload),
  },
  mediaUrl: async () => null,
  createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
}));

vi.mock('../../src/platform/session', () => ({
  session: { get: () => ({ status: 'signed-in', user: { id: 'local-reader' } }), subscribe: () => () => {} },
}));

import { ThreadDialog } from '../../src/features/messages/ThreadDialog';

afterEach(cleanup);

describe('the thread dialog', () => {
  it('uses one accessible Back control and one composer in a full-screen DM thread', async () => {
    const load = vi.fn(async () => ({ root: { id: 'root', content: 'Private root' }, replies: [] }));
    const close = vi.fn();
    const view = render(<ThreadDialog scopeId="private" messageId="root" liveVersion=""
      reportScope={{ targetType: 'dm' }} parentLabel="Group sample" fullscreen docked
      load={load} post={vi.fn()} onPosted={vi.fn()} onClose={close} />);
    const overlay = view.getByRole('dialog', { name: 'Thread' });
    expect(overlay.parentElement?.classList.contains('ui-dialog-veil--fullscreen')).toBe(true);
    const back = view.getByRole('button', { name: 'Back to conversation' });
    expect(document.activeElement).toBe(back);
    expect(view.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(await view.findByText('Private root')).toBeTruthy();
    expect(view.getAllByRole('textbox', { name: 'Reply in thread' })).toHaveLength(1);
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(close).toHaveBeenCalledOnce();
  });

  it('reads the real root and sends a reply against that root even when opened from a reply', async () => {
    const load = vi.fn(async () => ({
      root: { id: 'root', content: 'Original message' },
      replies: [{ id: 'child', content: 'First reply' }],
    }));
    const post = vi.fn(async (_payload: unknown) => ({ id: 'new', content: 'Another reply' }));
    const posted = vi.fn();
    const view = render(<ThreadDialog scopeId="channel" messageId="child" liveVersion=""
      load={load} post={post} onPosted={posted} onClose={() => {}} />);
    expect(await view.findByText('First reply')).toBeTruthy();
    expect(load).toHaveBeenCalledWith('child');
    fireEvent.change(view.getByRole('textbox', { name: 'Reply in thread' }), { target: { value: 'Another reply' } });
    fireEvent.click(view.getByRole('button', { name: 'Reply' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ content: 'Another reply', replyToId: 'root', clientNonce: expect.stringMatching(/^[a-f0-9]{32}$/) }));
    await waitFor(() => expect(posted).toHaveBeenCalledOnce());
  });
});
