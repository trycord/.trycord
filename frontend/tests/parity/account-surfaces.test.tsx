// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAnnouncements, LiveAnnouncements } from '../../src/features/account-surfaces/Announcements';
import { Collections } from '../../src/features/account-surfaces/Collections';
import { AnnouncementApi, CollectionApi, safeInstancePath, safeSavedLink } from '../../src/features/account-surfaces/api';
import { Api, ApiError } from '../../src/platform/api';

const notice = { id: 'a', body: 'Scheduled maintenance', level: 'warning' as const, active: true,
  linkLabel: 'Details', linkHref: '/status', createdAt: '2026-03-01T10:00:00Z', updatedAt: null, expiresAt: null };
const collection = { id: 'c', serverId: 's', serverName: 'Studio', ownerId: 'owner', name: 'Useful links',
  visibility: 'community' as const, itemCount: 1 };
const item = { id: 'l', itemId: 'l', itemType: 'link' as const, itemRef: 'https://example.test/guide', title: 'Guide',
  createdAt: '2026-03-01T10:00:00Z' };

beforeEach(() => {
  vi.spyOn(AnnouncementApi, 'capabilities').mockResolvedValue({ showOnHomepage: true });
  vi.spyOn(AnnouncementApi, 'all').mockResolvedValue([notice]);
  vi.spyOn(AnnouncementApi, 'live').mockResolvedValue([notice]);
  vi.spyOn(CollectionApi, 'list').mockResolvedValue([collection]);
  vi.spyOn(CollectionApi, 'get').mockResolvedValue({ ...collection, items: [item] });
  vi.spyOn(Api, 'servers').mockResolvedValue([{ id: 's', name: 'Studio' } as Awaited<ReturnType<typeof Api.servers>>[number]]);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });

describe('announcements', () => {
  it('only offers write controls after the server authorizes administration', async () => {
    vi.mocked(AnnouncementApi.all).mockRejectedValue(new ApiError('PERMISSION_DENIED', 'no access', 403));
    render(<AdminAnnouncements />);
    expect(await screen.findByText('Only platform administrators can manage announcements.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New announcement' })).toBeNull();
  });

  it('sends the existing body/level/link/expiry contract and reloads after publishing', async () => {
    const create = vi.spyOn(AnnouncementApi, 'create').mockResolvedValue(notice);
    render(<AdminAnnouncements />);
    fireEvent.click(await screen.findByRole('button', { name: 'New announcement' }));
    await waitFor(() => expect((screen.getByRole('checkbox', {name:'Also show on the public homepage'}) as HTMLInputElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText('Announcement text', { exact: false }), { target: { value: ' Maintenance soon ' } });
    fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'critical' } });
    fireEvent.change(screen.getByLabelText('Link path (optional)'), { target: { value: '/status' } });
    fireEvent.change(screen.getByLabelText('Link label (optional)'), { target: { value: 'Check status' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish announcement' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({
      body: 'Maintenance soon', level: 'critical', linkHref: '/status', linkLabel: 'Check status', expiresAt: null, showOnHomepage: false,
    }));
    await waitFor(() => expect(AnnouncementApi.all).toHaveBeenCalledTimes(2));
  });

  it('offers public homepage only if backend capability is confirmed', async () => {
    const create = vi.spyOn(AnnouncementApi, 'create').mockResolvedValue({ ...notice, showOnHomepage: true });
    render(<AdminAnnouncements />);
    fireEvent.click(await screen.findByRole('button', { name: 'New announcement' }));
    const checkbox = screen.getByRole('checkbox', { name: 'Also show on the public homepage' }) as HTMLInputElement;
    await waitFor(() => expect(checkbox.disabled).toBe(false));
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByLabelText('Announcement text', { exact: false }), { target: { value: 'Public notice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish announcement' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ body: 'Public notice', showOnHomepage: true })));
  });
  it('never offers an ineffective public opt-in on an older backend', async () => {
    vi.mocked(AnnouncementApi.capabilities).mockRejectedValue(new ApiError('NOT_FOUND','old backend',404));
    render(<AdminAnnouncements />);
    fireEvent.click(await screen.findByRole('button', {name:'New announcement'}));
    expect(await screen.findByText('Public homepage publishing requires an updated backend.')).toBeTruthy();
    expect((screen.getByRole('checkbox',{name:'Also show on the public homepage'}) as HTMLInputElement).disabled).toBe(true);
  });

  it('shows live notices but never links to external or browser-special paths', async () => {
    vi.mocked(AnnouncementApi.live).mockResolvedValue([
      notice, { ...notice, id: 'b', linkHref: String.raw`/\external.test`, linkLabel: 'Unsafe', body: 'Other notice' },
    ]);
    vi.useFakeTimers();
    render(<LiveAnnouncements />);
    await act(async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(4000); });
    expect(screen.getByRole('link', { name: 'Details' }).getAttribute('href')).toBe('/status');
    expect(screen.queryByRole('link', { name: 'Unsafe' })).toBeNull();
    expect(safeInstancePath('/status?tab=events')).toBe('/status?tab=events');
    expect(safeInstancePath('//example.test')).toBeNull();
  });

  it('uses the app mount for app destinations without moving public links', async () => {
    const base = document.createElement('base');
    const routing = document.createElement('meta');
    base.href = '/app/';
    routing.name = 'trycord-history';
    routing.content = 'legacy-server';
    document.head.append(base, routing);
    try {
      vi.mocked(AnnouncementApi.live).mockResolvedValue([
        { ...notice, linkHref: '/developer', linkLabel: 'Developer tools' },
        { ...notice, id: 'public', linkHref: '/changelog', linkLabel: 'Changelog' },
      ]);
      vi.useFakeTimers();
      render(<LiveAnnouncements />);
      await act(async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(4000); });
      expect(screen.getByRole('link', { name: 'Developer tools' }).getAttribute('href')).toBe('/app/home/developer');
      expect(screen.getByRole('link', { name: 'Changelog' }).getAttribute('href')).toBe('/changelog');
    } finally { base.remove(); routing.remove(); }
  });

  it('delays four seconds, dismisses after five, and never repeats unchanged notices or dismissed cards', async () => {
    vi.useFakeTimers();
    render(<LiveAnnouncements />);
    await act(async () => { await Promise.resolve(); await vi.advanceTimersByTimeAsync(3999); });
    expect(screen.queryByText(notice.body)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getByText(notice.body)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
    expect(screen.getByText(notice.body).closest('.tc-system-banner')?.getAttribute('data-phase')).toBe('enter');
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getByText(notice.body).closest('.tc-system-banner')?.getAttribute('data-phase')).toBe('exit');
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.queryByText(notice.body)).toBeNull();
    await act(async () => { window.dispatchEvent(new Event('trycord:announcements-changed')); await Promise.resolve(); await vi.advanceTimersByTimeAsync(70000); });
    expect(screen.queryByText(notice.body)).toBeNull();
    vi.mocked(AnnouncementApi.live).mockResolvedValue([{...notice, body:'Changed notice'}]);
    await act(async () => { window.dispatchEvent(new Event('trycord:announcements-changed')); await Promise.resolve(); await vi.advanceTimersByTimeAsync(4000); });
    fireEvent.click(screen.getByRole('button',{name:'Dismiss announcement'}));
    expect(screen.queryByText('Changed notice')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(70000); });
    expect(screen.queryByText('Changed notice')).toBeNull();
  });

  it('retirement and confirmed deletion invoke their own contracts', async () => {
    const update = vi.spyOn(AnnouncementApi, 'update').mockResolvedValue({ ...notice, active: false });
    const remove = vi.spyOn(AnnouncementApi, 'remove').mockResolvedValue({ ok: true });
    render(<AdminAnnouncements />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retire' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(notice.id, { active: false }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(remove).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog.querySelector<HTMLButtonElement>('.ui-button--danger')!);
    await waitFor(() => expect(remove).toHaveBeenCalledWith(notice.id));
  });
});

describe('saved collections', () => {
  it('renders shared collections read-only for a non-owner', async () => {
    render(<Collections userId="reader" collectionId="c" />);
    const link = await screen.findByRole('link', { name: 'Guide' });
    expect(link.getAttribute('href')).toBe('https://example.test/guide');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.queryByRole('button', { name: 'Edit collection' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove Guide' })).toBeNull();
  });

  it('adds and removes links as the owner', async () => {
    const add = vi.spyOn(CollectionApi, 'addLink').mockResolvedValue(item);
    const remove = vi.spyOn(CollectionApi, 'removeItem').mockResolvedValue({ ok: true });
    render(<Collections userId="owner" collectionId="c" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save a link' }));
    fireEvent.change(screen.getByLabelText('Link address'), { target: { value: 'https://example.test/new' } });
    fireEvent.change(screen.getByLabelText('Title (optional)'), { target: { value: ' New ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save link' }));
    await waitFor(() => expect(add).toHaveBeenCalledWith('c', 'https://example.test/new', 'New'));
    await waitFor(() => expect(CollectionApi.get).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Guide' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('c', 'l'));
    expect(safeSavedLink('javascript:alert(1)')).toBeNull();
    expect(safeSavedLink('https://name:password@example.test')).toBeNull();
  });

  it('uses the existing member communities and defaults new collections to private', async () => {
    const create = vi.spyOn(CollectionApi, 'create').mockResolvedValue({ ...collection, visibility: 'private' });
    render(<Collections userId="owner" />);
    fireEvent.click(await screen.findByRole('button', { name: 'New collection' }));
    expect((await screen.findByRole('option', { name: 'Studio' })).getAttribute('value')).toBe('s');
    fireEvent.change(screen.getByLabelText('Collection name'), { target: { value: 'Useful links' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create collection' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Useful links', serverId: 's', visibility: 'private' }));
    await waitFor(() => expect(window.location.pathname).toBe('/collections/c'));
  });
});
