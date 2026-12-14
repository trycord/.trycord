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
