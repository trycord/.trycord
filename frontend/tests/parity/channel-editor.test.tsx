// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SidebarChannelEditor } from '../../src/features/community/SidebarChannelEditor';
import { CommunityAdminApi } from '../../src/platform/communityAdminApi';
import { PagesApi } from '../../src/platform/pagesApi';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('edits a channel and saves a persisted @everyone override in the same dialog', async () => {
  let effect: 'inherit' | 'deny' = 'inherit';
  const saveChannel = vi.spyOn(PagesApi, 'saveChannel').mockResolvedValue({});
  vi.spyOn(CommunityAdminApi, 'overrides').mockImplementation(async () => ({
    channelId: 'announcements', categoryId: 'news', categoryOverrides: { MENTION_EVERYONE: 'allow' },
    all: ['SEND_MESSAGES', 'MENTION_EVERYONE'], overrides: { MENTION_EVERYONE: effect },
  }));
  const override = vi.spyOn(CommunityAdminApi, 'setOverride').mockImplementation(async () => { effect = 'deny'; return {}; });
  const saved = vi.fn(), close = vi.fn();
  render(<SidebarChannelEditor serverId="community" channel={{ id: 'announcements', name: 'announcements' }}
    categories={[{ id: 'news', name: 'News' }]} close={close} saved={saved} />);
  expect(screen.getByRole('dialog', { name: 'Edit Channel: announcements' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Topic'), { target: { value: 'Project updates' } });
  fireEvent.click(screen.getByRole('button', { name: 'Permissions' }));
  expect(screen.queryByRole('textbox', { name: 'Topic' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Overview' }));
  expect((screen.getByLabelText('Topic') as HTMLTextAreaElement).value).toBe('Project updates');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(saveChannel).toHaveBeenCalledWith('community', 'announcements', expect.objectContaining({ topic: 'Project updates' }));
  fireEvent.click(screen.getByRole('button', { name: 'Permissions' }));
  fireEvent.change(await screen.findByLabelText('Permission', { exact: true }), { target: { value: 'MENTION_EVERYONE' } });
  fireEvent.change(screen.getByLabelText('Override', { exact: true }), { target: { value: 'deny' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save override' }));
  await screen.findByText('Permission override saved.');
  expect(override).toHaveBeenCalledWith('community', 'channels', 'announcements', 'MENTION_EVERYONE', 'deny');
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});
