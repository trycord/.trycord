// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/platform/api';
import { CommunityAdminApi, type MemberNote } from '../../src/platform/communityAdminApi';
import { MemberManagement } from '../../src/features/community/MemberManagement';

const note: MemberNote = { id: 'note', userId: 'target', authorId: 'viewer', authorName: 'Moderator',
  body: 'Private fixture', createdAt: '2026-03-10T00:00:00Z', updatedAt: '2026-03-10T00:00:00Z' };

const info = { id: 'guild', name: 'Testing', permissions: ['KICK_MEMBERS'] };
function show(mod = info, viewer = 'viewer') {
  return render(<MemberManagement server="guild" member={{ id: 'target', displayName: 'Target' }}
    info={mod} roles={null} myId={viewer} done={() => {}} close={() => {}} />);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('fetches exactly one private note after opening it, then saves and explicitly deletes', async () => {
  const read = vi.spyOn(CommunityAdminApi, 'memberNote').mockResolvedValue({ note: null });
  const put = vi.spyOn(CommunityAdminApi, 'saveMemberNote').mockResolvedValue({ ok: true, note });
  const del = vi.spyOn(CommunityAdminApi, 'deleteMemberNote').mockResolvedValue({ ok: true, removed: true });
  show();
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Open moderator note' }));
  const editor = await screen.findByRole('textbox', { name: 'Moderator note' }) as HTMLTextAreaElement;
  expect(read).toHaveBeenCalledExactlyOnceWith('guild', 'target', expect.any(AbortSignal));
  expect(screen.getByText('No moderator note has been saved for this member.')).toBeTruthy();
  expect(editor.maxLength).toBe(2000);
  expect(screen.getByRole('button', {name:'Save moderator note'}).hasAttribute('disabled')).toBe(true);
  fireEvent.change(editor, {target: {value:'   Private fixture   '}});
  fireEvent.click(screen.getByRole('button', {name:'Save moderator note'}));
  expect(await screen.findByText('Moderator note saved.')).toBeTruthy();
  expect(put).toHaveBeenCalledWith('guild', 'target', 'Private fixture', expect.any(AbortSignal));
  fireEvent.click(screen.getByRole('button', {name:'Delete moderator note'}));
  expect(del).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name:'Keep note'}));
  expect(editor.value).toBe(note.body);
  expect(del).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name:'Delete moderator note'}));
  fireEvent.click(screen.getByRole('button', {name:'Confirm delete note'}));
  expect(await screen.findByText('Moderator note deleted.')).toBeTruthy();
  expect(del).toHaveBeenCalledWith('guild', 'target', expect.any(AbortSignal));
  expect(editor.value).toBe('');
});

it('does not expose a self note or infer permission from report access', () => {
  const read = vi.spyOn(CommunityAdminApi, 'memberNote');
  const self = show({ ...info, permissions: ['*'] }, 'target');
  expect(screen.queryByRole('button', { name: 'Open moderator note' })).toBeNull();
  self.unmount();
  show({ ...info, permissions: ['MANAGE_REPORTS'] });
  expect(screen.queryByRole('button', { name: 'Open moderator note' })).toBeNull();
  expect(read).not.toHaveBeenCalled();
});

it('retries a failed read without exposing text, then clears text if access is lost on a write', async () => {
  const read = vi.spyOn(CommunityAdminApi, 'memberNote').mockRejectedValueOnce(new Error('Read unavailable')).mockResolvedValue({ note });
  vi.spyOn(CommunityAdminApi, 'saveMemberNote').mockRejectedValue(new ApiError('PERMISSION_DENIED', 'No permission remains.', 403));
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Open moderator note' }));
  expect(await screen.findByText('Read unavailable')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'Moderator note' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(read).toHaveBeenCalledTimes(2);
  const editor = await screen.findByRole('textbox', { name: 'Moderator note' }) as HTMLTextAreaElement;
  expect(editor.value).toBe(note.body);
  fireEvent.change(editor, {target: {value:'Updated fixture'}});
  fireEvent.click(screen.getByRole('button', {name:'Save moderator note'}));
  expect(await screen.findByText('No permission remains.')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Moderator note' })).toBeNull());
});
