// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '../../src/platform/api';
import { EmberNotice } from '../../src/ui/EmberNotice';
import { MessageComposer } from '../../src/features/messages/Composer';
import { trackChatWrite, writeNotice } from '../../src/features/messages/WriteNotice';

afterEach(cleanup);

describe('Ember notices', () => {
  it('distinguishes rejection, unconfirmed delivery, and accepted delivery', async () => {
    const denied = new ApiError('NOT_ALLOWED', 'internal message not rendered', 403);
    expect(writeNotice('message', denied, false, true)).toMatchObject({
      title: 'Message not sent', tone: 'warning',
    });
    const write = trackChatWrite('reply');
    const transport = new ApiError('NETWORK', 'network', 0);
    await expect(write.post(async () => { throw transport; })).rejects.toBe(transport);
    expect(write.notice(transport).title).toBe('Delivery not confirmed');
    await write.post(async () => ({ id: 'existing-id' }));
    expect(write.notice(Error('Read failed'))).toMatchObject({
      title: 'Sent, but not refreshed here', tone: 'info',
    });
  });
  it('keeps actionable server-backed guidance in the originating composer', () => {
    const onDismissNotice = vi.fn();
    const onSend = vi.fn();
    const rate = writeNotice('edit', new ApiError('RATE_LIMITED', 'ignored', 429, 3), false, true);
    render(<MessageComposer label="Message #general" value="Keep my draft" onChange={() => {}} onSend={onSend}
      notice={rate} onDismissNotice={onDismissNotice} />);
    expect(screen.getByRole('alert').textContent).toContain('Wait at least 3 seconds');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('Keep my draft');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Ember notice' }));
    expect(onDismissNotice).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });
  it('labels announcements as instance information rather than a chat author', () => {
    render(<EmberNotice title="Information" label="Ember · Instance announcement">Scheduled maintenance</EmberNotice>);
    expect(screen.getByRole('status').textContent).toContain('Instance announcement');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
