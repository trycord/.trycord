// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaffSupportDesk, SupportDesk } from '../../src/features/support/SupportDesk';

const { request, readToken } = vi.hoisted(() => ({ request: vi.fn(), readToken: vi.fn() }));
vi.mock('../../src/platform/api', () => ({ request, ApiError: class extends Error {} }));
vi.mock('../../src/platform/token', () => ({ readToken }));
afterEach(() => { cleanup(); vi.resetAllMocks(); history.replaceState(null, '', '/'); });
const ticket = { id: 'real-id', category: 'safety', subject: 'A safety concern', status: 'OPEN', revision: 1,
  updatedAt: '2026-01-01T10:00:00Z' };
const detail = { ...ticket, entries: [{ revision: 1, author: 'requester', body: 'Private description', createdAt: ticket.updatedAt }] };

describe('instance support desk', () => {
  it('lets an unauthenticated person appeal by action ID, but never submit or read regular tickets', async () => {
    readToken.mockReturnValue(null);
    request.mockResolvedValue({});
    render(<SupportDesk />);
    expect(screen.getByRole('link', { name: 'Sign in to Trycord' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Submit ticket' })).toBeNull();
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Action ID'), { target: { value: 'action-id' } });
    fireEvent.change(screen.getByLabelText('Why should the decision be reconsidered?'), { target: { value: 'Please reconsider.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit appeal' }));
    expect(await screen.findByText(/Appeal submitted for review/)).toBeTruthy();
    expect(request.mock.calls).toEqual([['POST', '/api/appeals', { auth: false, body: { actionId: 'action-id', reason: 'Please reconsider.' } }]]);
  });

  it('prefills a private emailed action ID and removes the fragment before submitting', async () => {
    const id = 'a0b1c2d3-1234-4321-89ab-cd1234567890';
    history.replaceState(null, '', '/support/tickets#appeal=' + id);
    readToken.mockReturnValue(null);
    request.mockResolvedValue({});
    render(<SupportDesk />);
    expect((screen.getByLabelText('Action ID') as HTMLInputElement).value).toBe(id);
    expect(location.hash).toBe('');
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Why should the decision be reconsidered?'), { target: { value: 'Please reconsider.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit appeal' }));
    await screen.findByText(/Appeal submitted for review/);
    expect(request).toHaveBeenCalledWith('POST', '/api/appeals', { auth: false, body: { actionId: id, reason: 'Please reconsider.' } });
  });

  it('submits a private ticket and displays the saved ticket details from the backend', async () => {
    readToken.mockReturnValue('instance-session');
    request.mockImplementation((method, path) => method === 'POST' || path.endsWith('/real-id') ? Promise.resolve(detail) : Promise.resolve([]));
    render(<SupportDesk />);
    await screen.findByText('No tickets here.');
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: ticket.subject } });
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'Private description' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    expect(await screen.findByText('Private description')).toBeTruthy();
    expect(screen.getByText('Ticket submitted.')).toBeTruthy();
    expect(request).toHaveBeenCalledWith('POST', '/api/support/tickets', {
      body: { category: 'safety', subject: ticket.subject, body: 'Private description' }
    });
  });

  it('sends staff replies with the currently read revision and intended resulting state', async () => {
    request.mockImplementation((method, path) => {
      if (method === 'POST') return Promise.resolve({ ...detail, revision: 2, status: 'WAITING_FOR_YOU' });
      return Promise.resolve(path.endsWith('/real-id') ? detail : [ticket]);
    });
    render(<StaffSupportDesk canWrite />);
    fireEvent.click(await screen.findByRole('button', { name: ticket.subject }));
    await screen.findByText('Private description');
    fireEvent.click(screen.getByRole('button', { name: ticket.subject }));
    expect(screen.getByText('Private description')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Status after reply'), { target: { value: 'WAITING_FOR_YOU' } });
    fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'More details, please.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('POST', '/api/support/staff/tickets/real-id/replies', {
      body: { body: 'More details, please.', revision: 1, status: 'WAITING_FOR_YOU' }
    }));
  });
});
