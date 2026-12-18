// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const backend = vi.hoisted(() => ({ community: vi.fn(), updateCommunity: vi.fn() }));
vi.mock('../../src/platform/pagesApi', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/platform/pagesApi')>();
  return { ...actual, PagesApi: { ...actual.PagesApi, ...backend } };
});
vi.mock('../../src/platform/places', () => ({ loadPlaces: vi.fn() }));
import { CommunitySettings } from '../../src/screens/CommunityPages';

const fixture = { id: 'my-community', name: 'Local community', description: '', is_public: true,
  is_discoverable: true, federated: false, permissions: ['MANAGE_SERVER'] };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('explicitly saves federation independently of Discover', async () => {
  backend.community.mockResolvedValue(fixture);
  backend.updateCommunity.mockResolvedValue({ ...fixture, federated: true });
  const view = render(<CommunitySettings serverId={fixture.id} />);
  const federation = await view.findByRole('switch', { name: 'Federate this community' }) as HTMLInputElement;
  expect(federation.checked).toBe(false);
  fireEvent.click(federation);
  expect(backend.updateCommunity).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(backend.updateCommunity).toHaveBeenCalledWith(
    fixture.id, expect.objectContaining({ isPublic: true, isDiscoverable: true, federated: true })
  ));
  fireEvent.click(view.getByRole('switch', { name: 'Public community' }));
  expect(federation.disabled).toBe(true);
  expect(federation.checked).toBe(false);
});

it('does not expose the control to an ordinary member', async () => {
  backend.community.mockResolvedValue({ ...fixture, permissions: [] });
  const view = render(<CommunitySettings serverId={fixture.id} />);
  await view.findByText('Only people who can manage this community can change its settings.');
  expect(view.queryByRole('switch', { name: 'Federate this community' })).toBeNull();
});

it('previews Christmas decoration and only writes the preference on Save', async () => {
  vi.setSystemTime(new Date('2026-12-20T12:00:00+02:00'));
  try {
    backend.community.mockResolvedValue({ ...fixture, winter_decorations_2026: false });
    backend.updateCommunity.mockResolvedValue({ ...fixture, winter_decorations_2026: true });
    const view = render(<CommunitySettings serverId={fixture.id} />);
    const winter = await view.findByRole('switch', { name: 'Christmas baubles and light snow' });
    expect(view.container.querySelector('.tc-winter-glass')).toBeNull();
    fireEvent.click(winter);
    expect(view.container.querySelector('.tc-winter-glass')).not.toBeNull();
    expect(backend.updateCommunity).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(backend.updateCommunity).toHaveBeenCalledWith(
      fixture.id, expect.objectContaining({ winterDecorations2026: true })
    ));
  } finally { vi.useRealTimers(); }
});

it('does not present a decoration toggle or claim to save it on an older backend', async () => {
  vi.setSystemTime(new Date('2026-12-25T12:00:00+02:00'));
  try {
    backend.community.mockResolvedValue(fixture); // Older Pi: field absent.
    backend.updateCommunity.mockResolvedValue(fixture);
    const view = render(<CommunitySettings serverId={fixture.id} />);
    const save = await view.findByRole('button', { name: 'Save changes' });
    expect(view.queryByRole('switch', { name: 'Christmas baubles and light snow' })).toBeNull();
    fireEvent.click(save);
    await waitFor(() => expect(backend.updateCommunity).toHaveBeenCalled());
    expect(backend.updateCommunity.mock.calls[0]?.[1]).not.toHaveProperty('winterDecorations2026');
  } finally { vi.useRealTimers(); }
});
