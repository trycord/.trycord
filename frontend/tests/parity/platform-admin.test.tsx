// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformAdmin } from '../../src/screens/PlatformAdmin';
import { setSettingsPresentation, SETTINGS_PRESENTATION_KEY } from '../../src/features/settings/presentation';
import { platformAdminApi as api } from '../../src/platform/platformAdminApi';

const identity = (permissions: string[]) => ({ userId: 'staff', role: 'TEST', roleLabel: 'Staff role', permissions });

afterEach(() => { cleanup(); localStorage.removeItem(SETTINGS_PRESENTATION_KEY); history.replaceState(null, '', '/admin'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('platform administration', () => {
  it('does not request protected data without a platform identity', async () => {
    vi.spyOn(api, 'identity').mockRejectedValue(new Error('Forbidden'));
    const overview = vi.spyOn(api, 'overview');
    render(<PlatformAdmin />);
    expect((await screen.findByRole('alert')).textContent).toContain('Forbidden');
    expect(overview).not.toHaveBeenCalled();
  });

  it('has a separate identity and section permission gate on direct navigation', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.overview', 'platform.audit.view']));
    const settings = vi.spyOn(api, 'settings');
    render(<PlatformAdmin section="settings" />);
    expect(await screen.findByText('Your platform role does not grant access to this section.')).toBeTruthy();
    expect(settings).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Trust & Safety' }).getAttribute('href')).toBe('/admin/trust');
    expect(screen.queryByRole('link', { name: 'Instance Admin' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Audit log' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Configuration Centre' })).toBeNull();
  });

  it('searches all authorized tools without changing canonical routes or losing workspace boundaries', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const overview = vi.spyOn(api, 'overview').mockResolvedValue({
      users: 12, servers: 2, openReports: 5, openCases: 2, openAppeals: 0, enforcedUsers: 1, activeRestrictions: 1,
    });
    const { rerender } = render(<PlatformAdmin />);
    expect(await screen.findByRole('heading', { name: 'Instance status' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Operator tools' })).toBeTruthy();
    expect(screen.getByRole('link',{name:'Features and availability'}).getAttribute('href')).toBe('/admin/settings?area=features');
    expect(screen.getByRole('heading',{name:'Communications'})).toBeTruthy();
    expect(screen.getByRole('heading',{name:'Infrastructure'})).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Change settings view in Appearance' }).getAttribute('href')).toContain('/settings/appearance');
    const filter=screen.getByRole('searchbox',{name:'Find an admin tool'});
    fireEvent.change(filter,{target:{value:'publishing notices'}});
    expect(screen.getByText('No tools match your search.')).toBeTruthy();
    fireEvent.keyDown(filter,{key:'Escape'});
    expect(screen.getByRole('link',{name:'Operational notices'}).getAttribute('href')).toBe('/admin/incidents');
    fireEvent.change(filter,{target:{value:'database backups'}});
    expect(screen.getByRole('link',{name:'Database'})).toBeTruthy();
    expect(screen.queryByRole('link',{name:'Operational notices'})).toBeNull();
    fireEvent.keyDown(filter,{key:'Escape'});
    expect(screen.queryByRole('link', { name: 'Reports' })).toBeNull();
    expect(overview).not.toHaveBeenCalled();
    act(() => setSettingsPresentation('advanced'));
    expect(screen.getByRole('link',{name:'Operational notices'})).toBeTruthy();
    expect(localStorage.getItem(SETTINGS_PRESENTATION_KEY)).toBe('advanced');
    rerender(<PlatformAdmin section="trust" />);
    expect(await screen.findByRole('heading', { name: 'Trust & Safety overview' })).toBeTruthy();
    expect((await screen.findByRole('link', { name: /Open reports/ })).getAttribute('href')).toBe('/admin/reports');
    expect(screen.getByRole('link', { name: 'Audit log' }).getAttribute('href')).toBe('/admin/audit');
    expect(screen.queryByRole('link', { name: 'Configuration Centre' })).toBeNull();
  });

  it('opens a mobile category without mounting overview and gives canonical links and a real back target', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const status = vi.spyOn(api, 'configurationStatus');
    const { rerender } = render(<PlatformAdmin />);
    expect(await screen.findByRole('heading',{name:'Instance Admin'})).toBeTruthy();
    expect(screen.queryByRole('link',{name:'Configuration Centre'})).toBeNull();
    expect(screen.getAllByRole('link',{name:'Observatory'})).toHaveLength(1);
    expect(screen.getByRole('link',{name:'Observatory'}).getAttribute('href')).toBe('/admin/observatory');
    const features=screen.getByRole('link',{name:'Features'});
    expect(features.getAttribute('href')).toBe('/admin?tools=features');
    fireEvent.click(features);
    expect(await screen.findByRole('heading',{name:'Features'})).toBeTruthy();
    expect(screen.getByRole('link',{name:'All admin tools'}).getAttribute('href')).toBe('/admin');
    expect(screen.getByRole('link',{name:'Features and availability'}).getAttribute('href')).toBe('/admin/settings?area=features');
    expect(status).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link',{name:'Features and availability'}));
    rerender(<PlatformAdmin section="settings" />);
    expect(screen.queryByRole('navigation',{name:'Administration sections'})).toBeNull();
    expect(screen.getByRole('link',{name:'Back to Features'}).getAttribute('href')).toBe('/admin?tools=features');
  });

  it('keeps every current tool reachable in exactly one authorized workspace group', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue({ ...identity(['*']), capabilities: { serviceCredentials: true } });
    vi.spyOn(api, 'overview').mockResolvedValue({
      users: 0, servers: 0, openReports: 0, openCases: 0, openAppeals: 0, enforcedUsers: 0, activeRestrictions: 0,
    });
    const { rerender } = render(<PlatformAdmin />);
    const nav = () => within(screen.getByRole('navigation', { name: 'Administration sections' }));
    const routes = () => nav().getAllByRole('link').map(link => link.getAttribute('href')).filter(route => route?.startsWith('/admin')).sort();
    await screen.findByRole('navigation', { name: 'Administration sections' });
    expect(routes()).toEqual(['/admin', '/admin/settings?area=features', '/admin/settings', '/admin/approvals', '/admin/roles',
      '/admin/voice', '/admin/mail', '/admin/announcements', '/admin/pages', '/admin/system-monitor', '/admin/observatory', '/admin/diagnostics', '/admin/database', '/admin/credentials',
      '/admin/federation', '/admin/incidents'].sort());
    rerender(<PlatformAdmin section="trust" />);
    expect(routes()).toEqual(['/admin/trust', '/admin/users', '/admin/communities', '/admin/reports', '/admin/federated-reports',
      '/admin/cases', '/admin/appeals', '/admin/support', '/admin/gdpr', '/admin/audit'].sort());
  });

  it('routes Observatory through desktop and mobile admin navigation and rejects limited roles', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    history.replaceState(null, '', '/admin?tools=infrastructure');
    const { rerender } = render(<PlatformAdmin />);
    expect((await screen.findByRole('link',{name:'Observatory'})).getAttribute('href')).toBe('/admin/observatory');
    fireEvent.click(screen.getByRole('link',{name:'Observatory'}));
    rerender(<PlatformAdmin section="observatory" />);
    expect(await screen.findByRole('heading',{name:'Observatory'})).toBeTruthy();
    expect(screen.getByRole('link',{name:'Back to Infrastructure'}).getAttribute('href')).toBe('/admin?tools=infrastructure');
    cleanup();
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.overview']));
    const settings=vi.spyOn(api, 'settings'); settings.mockClear();
    render(<PlatformAdmin section="observatory" />);
    expect(await screen.findByText('Your platform role does not grant access to this section.')).toBeTruthy();
    expect(settings).not.toHaveBeenCalled();
    expect(screen.queryByRole('link',{name:'Observatory'})).toBeNull();
  });

  it('uses one authorized tool index and a stable section-to-landing Back link', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const { container, rerender } = render(<PlatformAdmin section="diagnostics" />);
    const rail = await screen.findByRole('navigation', { name: 'Administration sections' });
    expect(screen.getAllByRole('navigation', { name: 'Administration sections' })).toHaveLength(1);
    expect(rail.querySelector('a[aria-current="page"]')?.getAttribute('href')).toBe('/admin/diagnostics');
    expect(screen.getByRole('link', { name: 'Back to Instance overview' }).getAttribute('href')).toBe('/admin');
    expect(container.querySelector('.ta-console')?.getAttribute('data-landing')).toBe('false');
    rerender(<PlatformAdmin />);
    expect(container.querySelector('.ta-console')?.getAttribute('data-landing')).toBe('true');
  });

  it.each([['voice', '/admin/voice'], ['mail', '/admin/mail']])(
    'replaces a legacy %s area bookmark with its canonical editor before requesting settings',
    async (area, route) => {
      history.replaceState(null, '', '/admin/settings?area=' + area);
      vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
      const settings = vi.spyOn(api, 'settings');
      render(<PlatformAdmin section="settings" />);
      await waitFor(() => expect(location.pathname).toBe(route));
      expect(location.search).toBe('');
      expect(settings).not.toHaveBeenCalled();
    },
  );

  it('does not follow a legacy specialist deep link for a role without instance administration', async () => {
    history.replaceState(null, '', '/admin/settings?area=voice');
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.overview']));
    const settings = vi.spyOn(api, 'settings');
    render(<PlatformAdmin section="settings" />);
    await screen.findByText('Your platform role does not grant access to this section.');
    expect(location.pathname).toBe('/admin/settings');
    expect(settings).not.toHaveBeenCalled();
  });

  it('shows real service readings on the default overview without mutating configuration', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const configuration = vi.spyOn(api, 'configurationStatus').mockResolvedValue({ pendingRestart: ['one'] });
    vi.spyOn(api, 'database').mockResolvedValue({ dialect: 'sqlite', runtime: { connected: true } });
    vi.spyOn(api, 'mail').mockResolvedValue({ current: 'disabled', status: { ready: false } });
    const mutation = vi.spyOn(api, 'saveSetting');
    render(<PlatformAdmin />);
    expect(await screen.findByText('1 change needs a restart')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText('Delivery off')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Settings view' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
    await waitFor(() => expect(configuration).toHaveBeenCalledTimes(2));
    expect(mutation).not.toHaveBeenCalled();
  });

  it('opens the Trust & Safety desk by default for a moderation-only role', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.audit.view']));
    const overview = vi.spyOn(api, 'overview');
    render(<PlatformAdmin />);
    expect(await screen.findByRole('heading', { name: 'Trust & Safety overview' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Audit log' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Support tickets' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Service credentials' })).toBeNull();
    expect(overview).not.toHaveBeenCalled();
  });

  it('reserves the service credentials route itself for platform administration', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.overview', 'platform.audit.view']));
    render(<PlatformAdmin section="credentials" item="mail" />);
    expect(await screen.findByText('Your platform role does not grant access to this section.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Service credentials' })).toBeNull();
  });

  it('does not advertise a dead credential link on an older backend', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const { rerender } = render(<PlatformAdmin />);
    act(() => setSettingsPresentation('advanced'));
    expect(await screen.findByRole('link', { name: /^Platform roles/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Service credentials' })).toBeNull();
    rerender(<PlatformAdmin section="credentials" />);
    expect(await screen.findByText('Update the Trycord backend to enable Service credentials.')).toBeTruthy();
  });

  it('saves evidence to the linked report and does not offer a write for view-only staff', async () => {
    const read = ['platform.reports.view', 'platform.cases.view'];
    const staff = vi.spyOn(api, 'identity').mockResolvedValue(identity([...read, 'platform.cases.manage']));
    vi.spyOn(api, 'detail').mockResolvedValue({ id: 'report-a', reason: 'Target', caseId: 'case-a',
      case: { evidence: [{ id: 'existing', kind: 'NOTE', content: 'Prior snapshot' }] } });
    const add = vi.spyOn(api, 'addEvidence').mockResolvedValue({});
    const first = render(<PlatformAdmin section="reports" item="report-a" />);
    expect(await screen.findByText('Prior snapshot')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Evidence text'), { target: { value: '  Staff snapshot  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save evidence' }));
    expect(await screen.findByText('Evidence added.')).toBeTruthy();
    expect(add).toHaveBeenCalledWith('reports', 'report-a', 'Staff snapshot');
    first.unmount();
    staff.mockResolvedValue(identity(read));
    render(<PlatformAdmin section="reports" item="report-a" />);
    expect(await screen.findByText('Prior snapshot')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save evidence' })).toBeNull();
  });

  it('lifts just the selected feature after an explicit reason and keeps restriction labels readable', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.users.view', 'platform.users.lift']));
    const detail = vi.spyOn(api, 'detail').mockResolvedValueOnce({ id: 'user-a', user: { username: 'Target' },
      activeRestrictions: [{ id: 'first', kind: 'VOICE', reason: 'First' }, { id: 'second', kind: 'UPLOAD', reason: 'Second' }] })
      .mockResolvedValue({ id: 'user-a', user: { username: 'Target' }, activeRestrictions: [{ id: 'second', kind: 'UPLOAD', reason: 'Second' }] });
    const lift = vi.spyOn(api, 'liftRestriction').mockResolvedValue({});
    render(<PlatformAdmin section="users" item="user-a" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lift voice' }));
    expect(lift).not.toHaveBeenCalled();
    const confirm = screen.getByRole('button', { name: 'Confirm lift' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason for lifting'), { target: { value: 'Review complete' } });
    fireEvent.click(confirm);
    expect(await screen.findByText('Feature restriction lifted.')).toBeTruthy();
    expect(lift).toHaveBeenCalledWith('user-a', 'first', 'Review complete');
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: 'Lift upload' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lift voice' })).toBeNull();
  });

  it('only stages an available database password after explicit confirmation', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    const database = vi.spyOn(api, 'database').mockResolvedValue({
      dialect: 'mysql', credentialRotation: { allowed: true },
    });
    vi.spyOn(api, 'backups').mockResolvedValue({ backups: [] });
    const stage = vi.spyOn(api, 'stageDatabasePassword').mockImplementation(async () => {
      database.mockResolvedValue({ dialect: 'mysql', credentialRotation: { allowed: false }, pendingRestart: true });
      return { pendingRestart: true };
    });
    render(<PlatformAdmin section="database" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Replace database password' }));
    fireEvent.change(screen.getByLabelText('Replacement password'), { target: { value: 'sample-replacement' } });
    expect(stage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(stage).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Replace database password' }));
    expect((screen.getByLabelText('Replacement password') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Replacement password'), { target: { value: 'sample-replacement' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test and save replacement' }));
    expect(await screen.findByText(/Replacement saved for the next restart/)).toBeTruthy();
    expect(stage).toHaveBeenCalledWith('sample-replacement');
    expect(screen.queryByLabelText('Replacement password')).toBeNull();
  });

  it('shows only server rows and sends authorized report updates to its real contract', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.reports.view', 'platform.reports.manage']));
    const read = vi.spyOn(api, 'detail').mockResolvedValue({ id: 'report-1', reason: 'Reason', status: 'OPEN' });
    const save = vi.spyOn(api, 'setCaseStatus').mockResolvedValue({});
    render(<PlatformAdmin section="reports" item="report-1" />);
    fireEvent.change(await screen.findByLabelText('Review status'), { target: { value: 'UNDER_REVIEW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('reports', 'report-1', 'UNDER_REVIEW', ''));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: 'Add staff note' })).toBeNull();
  });

  it('guards instance-wide enforcement and requires explicit ban confirmation', async () => {
    const readIdentity = vi.spyOn(api, 'identity');
    readIdentity.mockResolvedValue(identity(['platform.users.view', 'platform.users.enforce']));
    vi.spyOn(api, 'detail').mockResolvedValue({ id: 'target', user: { id: 'target', username: 'Target' } });
    const enforce = vi.spyOn(api, 'enforceUser').mockResolvedValue({});
    const view = render(<PlatformAdmin section="users" item="target" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ban' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Test fixture' } });
    const submit = screen.getByRole('button', { name: 'Confirm ban' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /confirm this instance-wide ban/ }));
    fireEvent.click(submit);
    await screen.findByText('Account banned.');
    expect(enforce).toHaveBeenCalledWith('target', { actionType: 'ACCOUNT_BAN', reason: 'Test fixture', confirm: true });

    view.unmount();
    readIdentity.mockResolvedValue(identity(['platform.users.view']));
    render(<PlatformAdmin section="users" item="target" />);
    await screen.findByText('Target', { selector: 'h2' });
    expect(screen.queryByRole('button', { name: 'Ban' })).toBeNull();
  });

  it('does not display secret or arbitrary setting values in Advanced', async () => {
    localStorage.setItem(SETTINGS_PRESENTATION_KEY, 'advanced');
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['*']));
    vi.spyOn(api, 'settings').mockResolvedValue({
      categories: [{ id: 'x', label: 'Instance configuration', settings: [
        { key: 'secret', label: 'Credential', type: 'secret', set: true, value: 'never-display-a' },
        { key: 'externalUrl', label: 'External URL', type: 'url', value: 'never-display-b' },
      ] }], status: {},
    });
    render(<PlatformAdmin section="settings" />);
    expect(await screen.findByText('Configured (hidden)')).toBeTruthy();
    expect(screen.queryByText(/never-display/)).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('returns from a report to the same filtered page without exposing the search in a URL', async () => {
    vi.spyOn(api, 'identity').mockResolvedValue(identity(['platform.reports.view']));
    const records = Array.from({ length: 25 }, (_, i) => ({ id: 'report-' + i, reason: 'Record ' + i }));
    const load = vi.spyOn(api, 'list').mockResolvedValue(records);
    vi.spyOn(api, 'detail').mockResolvedValue({ id: 'report-1', reason: 'Record 1' });
    const { rerender, unmount } = render(<PlatformAdmin section="reports" />);
    fireEvent.change(await screen.findByLabelText('Report or reporter'), { target: { value: '  private lookup  ' } });
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'UNDER_REVIEW' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await screen.findByRole('link', { name: 'Record 1' });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith('reports',
      { limit: 25, offset: 25, q: 'private lookup', status: 'UNDER_REVIEW' }, expect.any(AbortSignal)));
    rerender(<PlatformAdmin section="reports" item="report-1" />);
    expect(await screen.findByRole('link', { name: 'Back to results' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to results' }).getAttribute('href')).not.toContain('private');
    rerender(<PlatformAdmin section="reports" />);
    expect((await screen.findByLabelText('Report or reporter') as HTMLInputElement).value).toBe('private lookup');
    expect((screen.getByLabelText('State') as HTMLSelectElement).value).toBe('UNDER_REVIEW');
    expect(screen.getByText('Page 2')).toBeTruthy();
    await waitFor(() => expect(load).toHaveBeenLastCalledWith('reports',
      { limit: 25, offset: 25, q: 'private lookup', status: 'UNDER_REVIEW' }, expect.any(AbortSignal)));
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith('reports', { limit: 25, offset: 0 }, expect.any(AbortSignal)));
    fireEvent.change(screen.getByLabelText('Report or reporter'), { target: { value: 'not persisted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    unmount();
    render(<PlatformAdmin section="reports" />);
    expect((await screen.findByLabelText('Report or reporter') as HTMLInputElement).value).toBe('');
  });
});
