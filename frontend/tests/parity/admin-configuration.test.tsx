// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';

const backend = vi.hoisted(() => ({ settings: vi.fn(), saveSetting: vi.fn(), resetSetting: vi.fn() }));
vi.mock('../../src/platform/platformAdminApi', () => ({ platformAdminApi: backend }));

import { AdminConfiguration } from '../../src/screens/AdminConfiguration';
import type { AdminSettings } from '../../src/platform/platformAdminApi';

const fixture = (): AdminSettings => ({
  categories: [
    { id: 'general', label: 'General', settings: [
      { key: 'instance.name', label: 'Instance name', type: 'string', value: 'Trycord', source: 'default' },
      { key: 'dashboard.mode', label: 'Dashboard deployment', type: 'string', value: 'bundled', source: 'environment' },
    ] },
    { id: 'registration', label: 'Registration and onboarding', settings: [
      { key: 'registration.enabled', label: 'Open registration', type: 'boolean', value: true, source: 'default', consequential: true },
    ] },
    { id: 'voice', label: 'Voice and video', settings: [
      { key: 'voice.enabled', label: 'Voice enabled', type: 'boolean', value: true, canonical: 'admin.voice', canonicalRoute: '/admin/voice' },
    ] },
    { id: 'mail', label: 'Email', settings: [
      { key: 'mail.mode', label: 'Delivery mode', type: 'string', value: 'disabled', allowed: ['disabled', 'smtp'], source: 'default' },
      { key: 'mail.apiAuthHeader', label: 'Auth header name', type: 'string', value: 'hidden-authorisation' },
      { key: 'mail.smtpPassword', label: 'SMTP password', type: 'secret', value: 'fixture-credential-that-must-not-render', set: true, locked: true },
    ] },
    { id: 'messaging', label: 'Messaging', settings: [
      { key: 'messaging.heartbeatMs', label: 'Heartbeat', type: 'integer', value: 30000, source: 'default',
        min: 1000, max: 300000, restartRequired: true },
    ] },
    { id: 'content', label: 'Content', settings: [
      { key: 'content.allowedUploadTypes', label: 'Allowed upload types', type: 'list', value: [], source: 'default' },
    ] },
  ],
  status: {},
});

afterEach(() => {
  cleanup(); vi.clearAllMocks(); history.replaceState(null, '', '/admin/settings');
});

describe('Configuration centre editing', () => {
  it('hydrates a valid area from the deep link and does not expose raw or secret fields', async () => {
    history.replaceState(null, '', '/admin/settings?area=mail');
    backend.settings.mockResolvedValue(fixture());
    const view = render(<AdminConfiguration />);
    const area = await view.findByRole('combobox', { name: 'Configuration area' }) as HTMLSelectElement;
    expect(area.value).toBe('mail');
    expect(view.getAllByRole('link', { name: 'Manage in Mail' })[0]?.getAttribute('href')).toBe('/admin/mail');
    expect(view.queryByRole('combobox', { name: 'Delivery mode' })).toBeNull();
    expect(view.queryByLabelText('Auth header name')).toBeNull();
    expect(view.queryByLabelText('SMTP password')).toBeNull();
    expect(view.container.textContent).not.toContain('hidden-authorisation');
    expect(view.container.textContent).not.toContain('fixture-credential-that-must-not-render');
    expect(view.queryByText('Instance name')).toBeNull();
    fireEvent.change(area, { target: { value: 'voice' } });
    expect(view.getByRole('link', { name: 'Manage in Voice and video' }).getAttribute('href')).toBe('/admin/voice');
    expect(view.queryByRole('switch', { name: 'Voice enabled' })).toBeNull();
  });

  it('requires confirmation to close registration and offers a confirmed reset from persisted state', async () => {
    const initial = fixture();
    const saved = fixture();
    saved.categories[1]!.settings[0]!.value = false;
    saved.categories[1]!.settings[0]!.source = 'instance';
    backend.settings.mockResolvedValue(initial);
    backend.saveSetting.mockResolvedValue(saved);
    backend.resetSetting.mockResolvedValue(initial);
    const view = render(<AdminConfiguration />);

    fireEvent.change(await view.findByRole('combobox', { name: 'Configuration area' }), { target: { value: 'registration' } });
    const registration = await view.findByRole('switch', { name: 'Open registration' });
    fireEvent.click(registration);
    fireEvent.click(view.getByRole('button', { name: 'Save open registration' }));
    let modal = await view.findByRole('dialog');
    expect(backend.saveSetting).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    expect(backend.saveSetting).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole('button', { name: 'Save open registration' }));
    modal = await view.findByRole('dialog');
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirm save' }));
    await view.findByText('Open registration saved.');
    expect(backend.saveSetting).toHaveBeenCalledWith('registration.enabled', false, true);
    expect((view.getByRole('switch', { name: 'Open registration' }) as HTMLInputElement).checked).toBe(false);

    fireEvent.click(view.getByRole('button', { name: 'Reset open registration' }));
    modal = await view.findByRole('dialog');
    expect(backend.resetSetting).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Reset setting' }));
    await view.findByText('Open registration reset.');
    expect(backend.resetSetting).toHaveBeenCalledWith('registration.enabled');
    expect((view.getByRole('switch', { name: 'Open registration' }) as HTMLInputElement).checked).toBe(true);
  });

  it('rejects invalid numbers and displays restart status from the save response', async () => {
    backend.settings.mockResolvedValue(fixture());
    const saved = fixture();
    saved.categories[4]!.settings[0]!.pendingRestart = true;
    saved.categories[4]!.settings[0]!.value = 64000;
    saved.status.pendingRestart = ['messaging.heartbeatMs'];
    backend.saveSetting.mockResolvedValue(saved);
    const view = render(<AdminConfiguration />);
    fireEvent.change(await view.findByRole('combobox', { name: 'Configuration area' }), { target: { value: 'messaging' } });
    const input = await view.findByRole('spinbutton', { name: 'Heartbeat' });
    fireEvent.change(input, { target: { value: '3' } });
    expect((view.getByRole('button', { name: 'Save heartbeat' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '64000' } });
    fireEvent.click(view.getByRole('button', { name: 'Save heartbeat' }));
    await waitFor(() => expect(backend.saveSetting).toHaveBeenCalledWith('messaging.heartbeatMs', 64000, false));
    await view.findByText('Heartbeat saved. Restart required for this change to take effect.');
  });

  it('sends arrays instead of a raw list string and leaves deployment-only controls read-only', async () => {
    backend.settings.mockResolvedValue(fixture());
    backend.saveSetting.mockResolvedValue(fixture());
    const view = render(<AdminConfiguration />);
    const area = await view.findByRole('combobox', { name: 'Configuration area' });
    expect((area as HTMLSelectElement).value).toBe('general');
    expect(view.queryByRole('switch', { name: 'Open registration' })).toBeNull();
    expect(view.queryByLabelText('Dashboard deployment')).toBeNull();
    expect(view.queryByRole('button', { name: 'Reset dashboard deployment' })).toBeNull();
    fireEvent.change(view.getByRole('searchbox', { name: 'Find settings' }), { target: { value: 'Allowed upload types' } });
    fireEvent.change(await view.findByLabelText('Allowed upload types'), { target: { value: 'text/plain, image/png\napplication/pdf' } });
    fireEvent.click(view.getByRole('button', { name: 'Save allowed upload types' }));
    await waitFor(() => expect(backend.saveSetting).toHaveBeenCalledWith('content.allowedUploadTypes',
      ['text/plain', 'image/png', 'application/pdf'], false));
  });
});

describe('Basic Configuration Centre', () => {
  it('shows a single specialist link and does not lose detailed fields in Advanced', async () => {
    const data = fixture();
    data.categories.find(row => row.id === 'voice')?.settings.push({
      key: 'voice.provider', label: 'Provider', type: 'string', value: 'mesh', canonical: 'admin.voice',
    });
    backend.settings.mockResolvedValue(data);
    history.replaceState(null, '', '/admin/settings?area=voice');
    const view = render(<AdminConfiguration basic />);
    await view.findByRole('link', { name: 'Manage in Voice and video' });
    expect(view.getAllByRole('link', { name: 'Manage in Voice and video' })).toHaveLength(1);
    expect(view.queryByRole('option', { name: 'Messaging' })).toBeNull();
    view.rerender(<AdminConfiguration />);
    const area = view.getByRole('combobox', { name: 'Configuration area' });
    fireEvent.change(area, { target: { value: 'messaging' } });
    expect(await view.findByRole('spinbutton', { name: 'Heartbeat' })).toBeTruthy();
  });
});
