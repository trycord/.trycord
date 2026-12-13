// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type SessionUser } from '../../src/platform/api';
import { session } from '../../src/platform/session';
import { JoinInvite } from '../../src/screens/CommunityPages';

const calls = vi.hoisted(() => ({ invitePreview: vi.fn(), acceptInvite: vi.fn(), navigate: vi.fn(), loadPlaces: vi.fn() }));
vi.mock('../../src/platform/legacy', () => ({}));
vi.mock('../../src/platform/pagesApi', async original => {
  const mod = await original<typeof import('../../src/platform/pagesApi')>();
  return { ...mod, PagesApi: { ...mod.PagesApi, invitePreview: calls.invitePreview, acceptInvite: calls.acceptInvite } };
});
vi.mock('../../src/platform/router', async original => ({
  ...await original<typeof import('../../src/platform/router')>(), navigate: calls.navigate,
}));
vi.mock('../../src/platform/places', async original => ({
  ...await original<typeof import('../../src/platform/places')>(), loadPlaces: calls.loadPlaces,
}));
const preview = (state: string) => ({
  server: { id: 'real-community', name: 'Private Makers', description: 'For members of this instance' },
  invite: { code: 'QA-INVITE', state },
});
const signIn = () => session.set({ status: 'signed-in', error: null, user: { id: 'member' } as SessionUser });
const signOut = () => session.set({ status: 'signed-out', error: null, user: null });
afterEach(() => { cleanup(); signOut(); vi.resetAllMocks(); });

describe('local invitation review', () => {
  it('does not request the community until signed in and removes the preview when signed out', async () => {
    signOut();
    calls.invitePreview.mockResolvedValue(preview('valid'));
    render(<JoinInvite code="QA-INVITE" />);
    expect(screen.getByRole('link', { name: 'Sign in to view invitation' }).getAttribute('href')).toBe('/login?next=%2Finvite%2FQA-INVITE');
    expect(calls.invitePreview).not.toHaveBeenCalled();
    act(signIn);
    await screen.findByText('Private Makers');
    expect(calls.invitePreview).toHaveBeenCalledWith('QA-INVITE', expect.any(AbortSignal));
    act(signOut);
    expect(screen.queryByText('Private Makers')).toBeNull();
    expect(calls.acceptInvite).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', 'Invitation expired'],
    ['revoked', 'Invitation revoked'],
    ['exhausted', 'Invitation used up'],
    ['future-state', 'Invitation not found'],
  ])('does not show private preview details or a join action for %s', async (state, title) => {
    signIn();
    calls.invitePreview.mockResolvedValue(preview(state));
    render(<JoinInvite code="QA-INVITE" />);
    await screen.findByText(title);
    expect(screen.queryByText('Private Makers')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join community' })).toBeNull();
  });

  it('offers email verification settings only when the server requires them, then permits a real retry', async () => {
    signIn();
    calls.invitePreview.mockResolvedValue(preview('valid'));
    calls.acceptInvite.mockRejectedValueOnce(new ApiError('EMAIL_NOT_VERIFIED', 'verify your email', 403))
      .mockResolvedValueOnce({ serverId: 'real-community' });
    render(<JoinInvite code="QA-INVITE" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join community' }));
    expect((await screen.findByRole('link', { name: 'Open email verification settings' })).getAttribute('href'))
      .toBe('/settings/security#recovery-email');
    fireEvent.click(screen.getByRole('button', { name: 'Try joining again' }));
    await waitFor(() => expect(calls.navigate).toHaveBeenCalledWith('/server/real-community'));
    expect(calls.acceptInvite.mock.calls).toEqual([['QA-INVITE'], ['QA-INVITE']]);
  });

  it('uses the authoritative join outcome when an invitation was revoked after preview', async () => {
    signIn();
    calls.invitePreview.mockResolvedValue(preview('valid'));
    calls.acceptInvite.mockRejectedValueOnce(new ApiError('INVITE_REVOKED', 'revoked', 400));
    render(<JoinInvite code="QA-INVITE" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Join community' }));
    await screen.findByText('Invitation revoked');
    expect(screen.queryByText('Private Makers')).toBeNull();
    expect(calls.navigate).not.toHaveBeenCalled();
  });

  it('does not make any API calls for a malformed code, and handles a valid-shaped missing invitation', async () => {
    signIn();
    const ui = render(<JoinInvite code="https://another.invalid" />);
    expect(screen.getByText('Invitation not found')).toBeTruthy();
    expect(calls.invitePreview).not.toHaveBeenCalled();
    calls.invitePreview.mockRejectedValue(new ApiError('INVITE_INVALID', 'invite not found', 404));
    ui.rerender(<JoinInvite code="NO-SUCH-CODE" />);
    await waitFor(() => expect(calls.invitePreview).toHaveBeenCalledWith('NO-SUCH-CODE', expect.any(AbortSignal)));
    await screen.findByText('Invitation not found');
  });
});
