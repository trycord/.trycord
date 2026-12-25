// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformAdmin } from '../../src/screens/PlatformAdmin';
import * as api from '../../src/platform/api';
import { incidentsApi, type IncidentRow } from '../../src/platform/incidentsApi';
import { platformAdminApi } from '../../src/platform/platformAdminApi';
import { pageSourceFormat } from '../../src/platform/legacy';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const blocks = (source: string) => pageSourceFormat.decode(source).blocks;
const page = { route: 'privacy', title: 'Privacy policy', legal: true, draft: blocks('Original policy.'), published: blocks('Original policy.'), status: 'PUBLISHED', draftAt: '2026-10-01', publishedAt: '2026-10-02' };
const incident: IncidentRow = { id: 'notice-1', kind: 'incident', status: 'monitoring', title: 'Chat delivery', summary: 'Delivery is recovering.', body: 'Original details.', updatedAt: '2026-12-01', startedAt: '2026-12-01', scheduledFor: null, resolvedAt: null };
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const signIn = () => vi.spyOn(platformAdminApi, 'identity').mockResolvedValue({ userId: 'local-admin', role: 'OWNER', roleLabel: 'Owner', permissions: ['*'] });

describe('admin publishing workflows', () => {
  it('discards local page edits and only publishes after typed confirmation', async () => {
    signIn();
    const next = { ...page, draft: blocks('Replacement policy.'), draftAt: '2026-12-01' };
    const call = vi.spyOn(api, 'request').mockImplementation(async (method, path) => {
      if (path.endsWith('/revisions')) return [{ id: 'r1', revision: 1, state: 'PUBLISHED' }] as never;
      if (method === 'PUT') return next as never;
      if (method === 'POST') return { ...next, published: next.draft, publishedAt: '2026-12-02' } as never;
      return page as never;
    });
    render(<PlatformAdmin section="pages" item="privacy" />);
    const source = await screen.findByLabelText('Page source') as HTMLTextAreaElement;
    expect(button('Publish update').disabled).toBe(true);
    fireEvent.change(source, { target: { value: 'Will be discarded.' } });
    fireEvent.click(button('Discard edits'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep editing' }));
    expect(source.value).toBe('Will be discarded.');
    fireEvent.click(button('Discard edits'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Discard edits' }));
    expect(source.value).toBe('Original policy.');
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
    fireEvent.change(source, { target: { value: 'Replacement policy.' } });
    fireEvent.click(button('Publish update'));
    expect(button('Confirm publish').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type privacy to confirm'), { target: { value: 'privacy' } });
    fireEvent.click(button('Confirm publish'));
    await screen.findByText('Published. The public page now uses this revision.');
    expect(call.mock.calls.map(([method]) => method)).toEqual(['GET', 'GET', 'PUT', 'POST']);
    fireEvent.click(button('Revision history'));
    await screen.findByText('Revision 1');
    expect(button('Publish update').disabled).toBe(true);
  });

  it('publishes a saved title-only draft containing a real operator label', async () => {
    signIn();
    const body = blocks('Operator: Example Real Name');
    let record = { ...page, draft: body, published: body };
    const call = vi.spyOn(api, 'request').mockImplementation(async (method) => {
      if (method === 'PUT') record = {...record, title: 'Updated privacy policy', draftAt: '2026-12-25'};
      if (method === 'POST') record = {...record, publishedAt: '2026-12-26'};
      return record as never;
    });
    render(<PlatformAdmin section="pages" item="privacy" />);
    const title = await screen.findByLabelText('Page title');
    fireEvent.change(title, {target: {value: 'Updated privacy policy'}});
    fireEvent.click(button('Save draft'));
    await screen.findByText('Draft saved on this instance. The public page has not changed.');
    expect(button('Publish update').disabled).toBe(false);
    fireEvent.click(button('Publish update'));
    fireEvent.change(screen.getByLabelText('Type privacy to confirm'), {target:{value:' privacy '}});
    fireEvent.click(button('Confirm publish'));
    await screen.findByText('Published. The public page now uses this revision.');
    expect(call.mock.calls.map(([method]) => method)).toEqual(['GET','GET','PUT','GET','POST']);
    expect(button('Publish update').disabled).toBe(true);
  });

  it('blocks operator-placeholder publication and retains drafts when a concurrent edit is found', async () => {
    signIn();
    const call = vi.spyOn(api, 'request').mockResolvedValueOnce(page).mockResolvedValue({ ...page, draft: blocks('Concurrent edit.') });
    render(<PlatformAdmin section="pages" item="privacy" />);
    const source = await screen.findByLabelText('Page source') as HTMLTextAreaElement;
    fireEvent.change(source, { target: { value: '[OPERATOR: Fill in contact details]' } });
    await screen.findByText(/Replace the OPERATOR instructions/);
    expect(button('Publish update').disabled).toBe(true);
    fireEvent.change(source, { target: { value: 'My edits.' } });
    fireEvent.click(button('Save draft'));
    await screen.findByText(/Someone changed this draft/);
    expect(call.mock.calls.map(([method]) => method)).toEqual(['GET', 'GET']);
    expect(source.value).toBe('My edits.');
    fireEvent.click(button('Reload saved version'));
    expect(within(screen.getByRole('dialog')).getByText(/Only your unsaved edits/)).toBeTruthy();
  });

  it('filters notices by type and identifies a disabled timeline', async () => {
    signIn();
    const list = vi.spyOn(incidentsApi, 'list').mockResolvedValueOnce([incident, { ...incident, id: 'notice-2', title: 'Database work', kind: 'maintenance', status: 'scheduled' }])
      .mockRejectedValue(new Error('the status page is not published'));
    const app = render(<PlatformAdmin section="incidents" />);
    await screen.findByRole('link', { name: 'Edit Chat delivery' });
    fireEvent.click(button('Maintenance'));
    expect(screen.queryByRole('link', { name: 'Edit Chat delivery' })).toBe(null);
    expect(screen.getByRole('link', { name: 'Edit Database work' })).toBeTruthy();
    app.unmount();
    render(<PlatformAdmin section="incidents" />);
    await screen.findByText(/does not provide an administrative list/);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('reviews a maintenance notice without posting until confirmed, then updates without changing the schedule', async () => {
    signIn();
    const saved: IncidentRow = { ...incident, kind: 'maintenance', status: 'scheduled', title: 'Database work', summary: 'Maintenance expected.', body: '', scheduledFor: '2026-12-21T18:00:00.000Z' };
    const create = vi.spyOn(incidentsApi, 'create').mockResolvedValue(saved);
    const update = vi.spyOn(incidentsApi, 'update').mockResolvedValue({ ...saved, status: 'resolved' });
    render(<PlatformAdmin section="incidents" item="new" />);
    fireEvent.change(await screen.findByLabelText('Notice type'), { target: { value: 'maintenance' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: saved.title } });
    fireEvent.change(screen.getByLabelText('Public summary'), { target: { value: saved.summary } });
    fireEvent.change(screen.getByLabelText(/Scheduled for/), { target: { value: '2026-12-21T18:00' } });
    fireEvent.click(button('Review notice'));
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(button('Keep editing'));
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(button('Review notice'));
    fireEvent.click(button('Post notice'));
    await screen.findByText('Notice posted.');
    expect(create).toHaveBeenCalledWith({ kind: 'maintenance', status: 'scheduled', title: saved.title, summary: saved.summary, body: '', scheduledFor: new Date('2026-12-21T18:00').toISOString() });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'resolved' } });
    fireEvent.click(button('Review changes'));
    fireEvent.click(button('Update notice'));
    await waitFor(() => expect(update).toHaveBeenCalledWith(saved.id, { status: 'resolved', title: saved.title, summary: saved.summary, body: '' }));
    await screen.findByText('Notice updated.');
  });
});
