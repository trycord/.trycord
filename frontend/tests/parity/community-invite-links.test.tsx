// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityInvites } from '../../src/screens/CommunityPages';
import { PagesApi, type InviteRow } from '../../src/platform/pagesApi';

const active: InviteRow = { id: 'one', code: 'QA-INVITE', uses: 0 };
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); document.querySelector('base')?.remove();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
});

it('copies a full same-origin URL under the instance mount and hides copy for closed links', async () => {
  const base = document.createElement('base');
  base.setAttribute('href', '/app/');
  document.head.append(base);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  vi.spyOn(PagesApi, 'invites').mockResolvedValue([
    active,
    { id: 'two', code: 'QA-REVOKED', revoked: true },
    { id: 'three', code: 'QA-EXPIRED', expires_at: '2000-01-01T00:00:00Z' },
    { id: 'four', code: 'QA-USED', uses: 1, max_uses: 1 },
  ]);
  render(<CommunityInvites serverId="test" />);
  const field = await screen.findByRole('textbox', { name: 'Invite URL' }) as HTMLInputElement;
  const full = location.origin + '/app/invite/QA-INVITE';
  expect(field.value).toBe(full);
  expect(field.readOnly).toBe(true);
  for (const state of ['Revoked', 'Expired', 'Used up']) expect(screen.getByText(state)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
  expect(await screen.findByText('Invite link copied.')).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(full);
});

it('leaves the full link selected when clipboard write is rejected by the browser', async () => {
  vi.spyOn(PagesApi, 'invites').mockResolvedValue([active]);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } });
  render(<CommunityInvites serverId="test" />);
  const field = await screen.findByRole('textbox', { name: 'Invite URL' }) as HTMLInputElement;
  fireEvent.click(screen.getByRole('button', { name: 'Copy invite link' }));
  await screen.findByText(/Link selected/);
  expect(document.activeElement).toBe(field);
  expect(field.selectionStart).toBe(0);
  expect(field.selectionEnd).toBe(field.value.length);
});

it('offers the newly issued full link after creation and preserves revoke confirmation', async () => {
  const invites = vi.spyOn(PagesApi, 'invites').mockResolvedValueOnce([]).mockResolvedValueOnce([active])
    .mockResolvedValue([{ ...active, revoked: true }]);
  const create = vi.spyOn(PagesApi, 'createInvite').mockResolvedValue(active);
  const revoke = vi.spyOn(PagesApi, 'revokeInvite').mockResolvedValue({});
  render(<CommunityInvites serverId="test" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Create invite' }));
  await waitFor(() => expect(create).toHaveBeenCalledWith('test'));
  expect(await screen.findByRole('textbox', { name: 'Invite URL' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
  expect(revoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm revoke' }));
  expect(await screen.findByText('Revoked', { exact: true })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Copy invite link' })).toBeNull();
  expect(invites).toHaveBeenCalledTimes(3);
});
