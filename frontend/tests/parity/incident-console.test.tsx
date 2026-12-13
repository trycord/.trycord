// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IncidentConsole, PublicIncidentTimeline } from '../../src/screens/IncidentConsole';
import { incidentsApi, type IncidentRow } from '../../src/platform/incidentsApi';

const record: IncidentRow = { id: 'ops-one', kind: 'incident', status: 'investigating', title: 'Delivery delay', summary: 'Some deliveries are late.',
  body: null, startedAt: '2026-03-01T10:00:00Z', scheduledFor: null, resolvedAt: null, updatedAt: '2026-03-01T10:00:00Z' };
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe('operational notices', () => {
  it('only posts after public confirmation and uses a real UTC maintenance date', async () => {
    const post = vi.spyOn(incidentsApi, 'create').mockResolvedValue({ ...record, kind: 'maintenance', status: 'scheduled' });
    render(<IncidentConsole item="new" />);
    fireEvent.change(screen.getByLabelText('Notice type'), { target: { value: 'maintenance' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Service window' } });
    fireEvent.change(screen.getByLabelText('Public summary'), { target: { value: 'A brief interruption is planned.' } });
    fireEvent.change(screen.getByLabelText(/Scheduled for/), { target: { value: '2026-03-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review notice' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Post notice' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ kind: 'maintenance', status: 'scheduled', title: 'Service window',
      summary: 'A brief interruption is planned.', body: '', scheduledFor: new Date('2026-03-01T10:00').toISOString() }));
  });
  it('clears or replaces only editable fields when updating an existing notice', async () => {
    vi.spyOn(incidentsApi, 'get').mockResolvedValue(record);
    const update = vi.spyOn(incidentsApi, 'update').mockResolvedValue({ ...record, status: 'resolved' });
    render(<IncidentConsole item="ops-one" />);
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'resolved' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Update notice' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith(record.id, { status: 'resolved', title: record.title, summary: record.summary, body: '' }));
    expect(await screen.findByText('Notice updated.', { exact: false })).toBeTruthy();
  });
  it('uses the public timeline and renders its message as text', async () => {
    vi.spyOn(incidentsApi, 'status').mockResolvedValue({ incidents: [{ ...record, summary: '<b>Literal text</b>' }],
      maintenance: [], openIncidents: 1, summary: '1 open incident' });
    const view = render(<PublicIncidentTimeline />);
    expect(await screen.findByText('<b>Literal text</b>')).toBeTruthy();
    expect(view.container.querySelector('b')).toBeNull();
    expect(screen.getByText('No maintenance notices have been recorded.')).toBeTruthy();
  });
});
