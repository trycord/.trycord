// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PagesApi } from '../../src/platform/pagesApi';
import { resetBackend, setApiUrl } from '../../src/platform/config';
import { writeToken } from '../../src/platform/token';
import { downloadFilename, fileLibraryRoute, fileSize, WorkspaceFilesApi, type WorkspaceFile } from '../../src/platform/workspaceFilesApi';
import { WorkspaceFiles, canRemoveWorkspaceFile } from '../../src/screens/WorkspaceFiles';

const file: WorkspaceFile = { id: 'id-1', serverId: 'space-1', name: 'Release notes.txt', mime: 'text/plain',
  size: 15, uploadedBy: 'owner', createdAt: '2026-03-01T10:00:00Z' };

beforeEach(() => {
  vi.spyOn(WorkspaceFilesApi, 'list').mockResolvedValue([file]);
  vi.spyOn(PagesApi, 'community').mockResolvedValue({ id: 'space-1', name: 'Studio', permissions: ['SEND_MESSAGES'] });
});
afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); resetBackend(); localStorage.clear();
});

describe('workspace files page', () => {
  it('renders the list link, size, filter, explicit upload and no removal for another member', async () => {
    render(<WorkspaceFiles server="space-1" viewerId="other" />);
    const link = await screen.findByRole('link', { name: file.name });
    expect(link.getAttribute('href')).toBe('/server/space-1/workspace/file/id-1');
    expect(screen.getByText(/15 B/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload a file' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Release notes.txt' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter files'), { target: { value: 'absent' } });
    expect(screen.getByText('No files match this filter.')).toBeTruthy();
  });

  it('names the destination and does not upload until the explicit submit button', async () => {
    const upload = vi.spyOn(WorkspaceFilesApi, 'upload').mockResolvedValue(file);
    render(<WorkspaceFiles server="space-1" viewerId="owner" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Upload a file' }));
    expect(screen.getByText('Members of this community can see and download files stored here.')).toBeTruthy();
    const local = new File(['sample'], 'Release notes.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Choose a file'), { target: { files: [local] } });
    expect(upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Upload file' }));
    await waitFor(() => expect(upload).toHaveBeenCalledWith('space-1', local));
    expect(await screen.findByText('Uploaded Release notes.txt.')).toBeTruthy();
  });

  it('can open detail by slug and acknowledges that an absent file cannot be shown', async () => {
    const view = render(<WorkspaceFiles server="studio" item="id-1" viewerId="owner" />);
    expect(await screen.findByRole('heading', { name: 'Release notes.txt' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download file' })).toBeTruthy();
    view.rerender(<WorkspaceFiles server="studio" item="missing" viewerId="owner" />);
    expect(await screen.findByText('This file is not in this community’s library.')).toBeTruthy();
  });

  it('checks ownership/moderator UI and asks before destructive removal', async () => {
    expect(canRemoveWorkspaceFile(file, 'owner', false)).toBe(true);
    expect(canRemoveWorkspaceFile(file, 'other', false)).toBe(false);
    expect(canRemoveWorkspaceFile(file, 'other', true)).toBe(true);
    const remove = vi.spyOn(WorkspaceFilesApi, 'remove').mockResolvedValue({ ok: true });
    render(<WorkspaceFiles server="space-1" viewerId="owner" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Release notes.txt' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove file' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('space-1', 'id-1'));
  });
});

describe('workspace file transport', () => {
  it('downloads bytes using only a scoped path and authorization, never a returned URL', async () => {
    setApiUrl('https://instance.test');
    writeToken('synthetic-session');
    const fetch = vi.fn().mockResolvedValue(new Response('file bytes', {
      headers: { 'Content-Type': 'text/plain' },
    }));
    vi.stubGlobal('fetch', fetch);
    const blob = await WorkspaceFilesApi.download('community name', 'file/one');
    expect(blob.type).toBe('application/octet-stream');
    expect(await blob.text()).toBe('file bytes');
    expect(fetch).toHaveBeenCalledWith('https://instance.test/api/servers/community%20name/files/file%2Fone/download',
      expect.objectContaining({ headers: { Authorization: 'Bearer synthetic-session', Accept: '*/*' }, redirect: 'error' }));
    expect(fileLibraryRoute('x/y', 'f/g')).toBe('/server/x%2Fy/workspace/file/f%2Fg');
    expect(downloadFilename('../hello.txt')).toBe('.._hello.txt');
    expect(fileSize(1024)).toBe('1 KB');
  });

  it('does not save a fallback HTML sign-in page as a file', async () => {
    setApiUrl('https://instance.test');
    writeToken('synthetic-session');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<p>Sign in</p>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })));
    await expect(WorkspaceFilesApi.download('test', 'file')).rejects.toThrow('did not return a file');
  });

  it('can download without newer AbortSignal APIs and still honors cancellation', async () => {
    setApiUrl('https://instance.test');
    writeToken('synthetic-session');
    vi.stubGlobal('AbortSignal', class {});
    const fetch = vi.fn((_url: string, init: RequestInit) => init.signal?.aborted
      ? Promise.reject(new Error('aborted'))
      : Promise.resolve(new Response('file bytes', { headers: { 'Content-Type': 'text/plain' } })));
    vi.stubGlobal('fetch', fetch);
    expect(await (await WorkspaceFilesApi.download('test', 'file')).text()).toBe('file bytes');
    const caller = new AbortController();
    caller.abort();
    await expect(WorkspaceFilesApi.download('test', 'file', caller.signal)).rejects.toThrow('could not be downloaded');
    expect(fetch.mock.calls[1]?.[1].signal?.aborted).toBe(true);
  });
});
