// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';

const backend = vi.hoisted(() => ({ settings: vi.fn(), saveSetting: vi.fn(), saveSettings: vi.fn(), resetSetting: vi.fn(), runtimeResources: vi.fn() }));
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
  it('omits dedicated Voice and Mail categories instead of mirroring their fields', async () => {
    history.replaceState(null, '', '/admin/settings?area=mail');
    backend.settings.mockResolvedValue(fixture());
    const view = render(<AdminConfiguration />);
    const area = await view.findByRole('combobox', { name: 'Configuration area' }) as HTMLSelectElement;
    expect(area.value).toBe('general');
    expect(view.queryByRole('option', { name: 'Email' })).toBeNull();
    expect(view.queryByRole('option', { name: 'Voice and video' })).toBeNull();
    fireEvent.change(area, { target: { value: '__all' } });
    expect(view.queryByText('Delivery mode')).toBeNull();
    expect(view.queryByText('Voice enabled')).toBeNull();
    expect(view.queryByRole('link', { name: /Manage in/ })).toBeNull();
    expect(view.container.textContent).not.toContain('hidden-authorisation');
    expect(view.container.textContent).not.toContain('fixture-credential-that-must-not-render');
    expect(view.getByLabelText('Instance name')).toBeTruthy();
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
  it('keeps unique settings while omitting specialist duplicates in both modes', async () => {
    const data = fixture();
    data.categories.find(row => row.id === 'voice')?.settings.push({
      key: 'voice.provider', label: 'Provider', type: 'string', value: 'mesh', canonical: 'admin.voice',
    });
    data.categories.push({ id: 'storage', label: 'Storage', settings: [
      { key: 'storage.provider', label: 'Storage provider', type: 'string', value: 'local', source: 'instance' },
      { key: 'storage.s3SecretKey', label: 'S3 secret', type: 'secret', set: true },
    ] });
    backend.settings.mockResolvedValue(data);
    history.replaceState(null, '', '/admin/settings?area=storage');
    const view = render(<AdminConfiguration basic credentialsAvailable />);
    await view.findByRole('link', { name: 'Manage storage credentials' });
    expect(view.getByLabelText('Storage provider')).toBeTruthy();
    expect(view.queryByText('S3 secret')).toBeNull();
    expect(view.queryByText('Saved by an operator')).toBeNull();
    expect(view.queryByRole('option', { name: 'Voice and video' })).toBeNull();
    expect(view.getByRole('option', { name: 'Messaging' })).toBeTruthy();
    const area = view.getByRole('combobox', { name: 'Configuration area' });
    expect(view.queryByRole('option', { name: 'Voice and video' })).toBeNull();
    fireEvent.change(area, { target: { value: 'messaging' } });
    expect(await view.findByRole('spinbutton', { name: 'Heartbeat' })).toBeTruthy();
    expect(view.getByRole('group',{name:'Communication'})).toBeTruthy();
    view.rerender(<AdminConfiguration credentialsAvailable />);
    expect(view.getByRole('spinbutton', { name: 'Heartbeat' })).toBeTruthy();
  });
});

it('retains a new backend diagnostic unless an existing editor actually covers its key', async () => {
  const data = fixture();
  data.categories.find(row => row.id === 'voice')?.settings.push({
    key: 'voice.futureDiagnostic', label: 'New relay diagnostic', type: 'string',
    value: 'server-data-not-yet-reviewed', canonical: 'admin.voice', source: 'environment',
    locked: true, lockedReason: 'Managed by this host.',
  });
  backend.settings.mockResolvedValue(data);
  history.replaceState(null, '', '/admin/settings?area=voice');
  const view = render(<AdminConfiguration />);
  expect(await view.findByText('New relay diagnostic')).toBeTruthy();
  expect(view.queryByText('Voice enabled')).toBeNull();
  expect(view.queryByText('server-data-not-yet-reviewed')).toBeNull();
  expect(view.getByText('Managed by this host.')).toBeTruthy();
});

it('groups new registered switches without adding an allowlist entry',async()=>{
  history.replaceState(null,'','/admin/settings?area=activities');
  const initial=fixture();
  const group={id:'example',name:'Example Game'};
  initial.categories.push({id:'activities',label:'Activities',settings:[
    {key:'activities.exampleEnabled',label:'Allow Example Game',type:'boolean',value:true,activitySwitch:'activity',activityGroup:group},
    {key:'activities.exampleMode',label:'Example mission',type:'boolean',value:false,activitySwitch:'mode',activityGroup:group},
    {key:'activities.unknown',label:'Unregistered boolean',type:'boolean',value:false,activityGroup:group},
    {key:'security.fake',label:'Sensitive unrelated key',type:'boolean',value:false,activitySwitch:'mode',activityGroup:group},
  ]});
  backend.settings.mockResolvedValue(initial);
  const view=render(<AdminConfiguration/>);
  const game=await view.findByRole('button',{name:'Example Game'});
  expect(game.getAttribute('aria-expanded')).toBe('false');
  expect(view.getByRole('switch',{name:'Allow Example Game'})).toBeTruthy();
  expect(view.queryByRole('switch',{name:'Example mission'})).toBeNull();
  fireEvent.click(game);
  expect(game.getAttribute('aria-expanded')).toBe('true');
  expect(view.getByRole('switch',{name:'Example mission'})).toBeTruthy();
  expect(view.queryByRole('switch',{name:'Unregistered boolean'})).toBeNull();
  expect(view.queryByRole('switch',{name:'Sensitive unrelated key'})).toBeNull();
});

it('keeps older game controls in their own submenus and finds nested settings by search',async()=>{
  history.replaceState(null,'','/admin/settings?area=activities');
  const initial=fixture();
  initial.categories.push({id:'activities',label:'Activities',settings:[
    {key:'activities.enabled',label:'Allow Activities',type:'boolean',value:true},
    {key:'activities.relayEnabled',label:'Allow Relay',type:'boolean',value:true},
    {key:'activities.relayMaxTeamSize',label:'Team size',type:'integer',value:2,min:1,max:5},
    {key:'activities.bridgeEnabled',label:'Allow Bridge',type:'boolean',value:true},
    {key:'activities.bridgeSolo',label:'Solo rescue',type:'boolean',value:false},
  ]});
  backend.settings.mockResolvedValue(initial);
  backend.saveSetting.mockResolvedValue({...initial,categories:initial.categories.map(category=>({...category,
    settings:category.settings.map(setting=>setting.key==='activities.relayEnabled'?{...setting,value:false}:setting),
  }))});
  const view=render(<AdminConfiguration basic/>);
  const relay=await view.findByRole('button',{name:'Relay'});
  expect(view.queryByRole('spinbutton',{name:'Team size'})).toBeNull();
  fireEvent.click(relay);
  expect(view.getByRole('spinbutton',{name:'Team size'})).toBeTruthy();
  expect(view.queryByRole('switch',{name:'Solo rescue'})).toBeNull();
  fireEvent.change(view.getByRole('searchbox',{name:'Find settings'}),{target:{value:'Team size'}});
  expect(view.getByRole('spinbutton',{name:'Team size'})).toBeTruthy();
  expect(view.queryByRole('button',{name:'Bridge'})).toBeNull();
  fireEvent.click(view.getByRole('switch',{name:'Allow Relay'}));
  fireEvent.click(view.getByRole('button',{name:'Save allow relay'}));
  fireEvent.click(within(await view.findByRole('dialog')).getByRole('button',{name:'Confirm save'}));
  await waitFor(()=>expect(backend.saveSetting).toHaveBeenCalledWith('activities.relayEnabled',false,false));
  expect((view.getByRole('switch',{name:'Allow Relay'}) as HTMLInputElement).checked).toBe(false);
  expect(view.getByRole('spinbutton',{name:'Team size'})).toBeTruthy();
});

it('reviews and saves drafts in collapsed games and other areas in one request', async () => {
  history.replaceState(null, '', '/admin/settings?area=activities');
  const initial = fixture();
  initial.categories.push({ id: 'activities', label: 'Activities', settings: [
    { key: 'activities.relayEnabled', label: 'Allow Relay', type: 'boolean', value: true },
    { key: 'activities.relayMaxTeamSize', label: 'Team size', type: 'integer', value: 2, min: 1, max: 5 },
  ] });
  backend.settings.mockResolvedValue(initial);
  backend.saveSettings.mockResolvedValue({ ...initial, changed: ['activities.relayMaxTeamSize', 'registration.enabled'] });
  const view = render(<AdminConfiguration />);
  const relay = await view.findByRole('button', { name: 'Relay' });
  fireEvent.click(relay);
  fireEvent.change(view.getByRole('spinbutton', { name: 'Team size' }), { target: { value: '4' } });
  fireEvent.click(relay);
  expect(view.queryByRole('spinbutton', { name: 'Team size' })).toBeNull();
  const area = view.getByRole('combobox', { name: 'Configuration area' });
  fireEvent.change(area, { target: { value: 'registration' } });
  fireEvent.click(view.getByRole('switch', { name: 'Open registration' }));
  fireEvent.click(view.getByRole('button', { name: 'Save all' }));
  let modal = await view.findByRole('dialog');
  expect(within(modal).getByText(/Team size:/)).toBeTruthy();
  expect(within(modal).getByText(/Open registration:/)).toBeTruthy();
  expect(backend.saveSettings).not.toHaveBeenCalled();
  fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
  fireEvent.click(view.getByRole('button', { name: 'Save all' }));
  modal = await view.findByRole('dialog');
  fireEvent.click(within(modal).getByRole('button', { name: 'Confirm save all' }));
  await view.findByText('2 settings saved.');
  expect(backend.saveSettings).toHaveBeenCalledExactlyOnceWith({
    'activities.relayMaxTeamSize': 4,
    'registration.enabled': false,
  }, true);
  expect(backend.saveSetting).not.toHaveBeenCalled();
  expect((view.getByRole('button', { name: 'Save all' }) as HTMLButtonElement).disabled).toBe(true);
});

it('blocks invalid edits even when hidden and keeps drafts when the batch fails', async () => {
  backend.settings.mockResolvedValue(fixture());
  const ready = render(<AdminConfiguration />);
  const area = await ready.findByRole('combobox', { name: 'Configuration area' });
  fireEvent.change(await ready.findByLabelText('Instance name'), { target: { value: 'Trycord Local' } });
  fireEvent.change(area, { target: { value: 'messaging' } });
  fireEvent.change(ready.getByRole('spinbutton', { name: 'Heartbeat' }), { target: { value: '3' } });
  fireEvent.change(area, { target: { value: 'general' } });
  const save = ready.getByRole('button', { name: 'Save all' }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  expect(ready.getByText('Fix or discard these edits before saving all: Heartbeat.')).toBeTruthy();
  fireEvent.change(area, { target: { value: 'messaging' } });
  fireEvent.change(ready.getByRole('spinbutton', { name: 'Heartbeat' }), { target: { value: '60000' } });
  backend.saveSettings.mockRejectedValueOnce(new Error('Rejected by instance'));
  fireEvent.click(save);
  fireEvent.click(within(await ready.findByRole('dialog')).getByRole('button', { name: 'Confirm save all' }));
  await ready.findByText('Rejected by instance Your drafts are still here.');
  expect((ready.getByRole('spinbutton', { name: 'Heartbeat' }) as HTMLInputElement).value).toBe('60000');
  fireEvent.change(area, { target: { value: 'general' } });
  expect((ready.getByLabelText('Instance name') as HTMLInputElement).value).toBe('Trycord Local');
});

it('explains why an enabled game is unavailable and keeps drafts across dashboard area links', async () => {
  const data = fixture();
  data.categories.push({ id: 'activities', label: 'Activities', settings: [
    { key: 'activities.relayEnabled', label: 'Allow Relay', type: 'boolean', value: true,
      activityAvailability: { active: 0, total: 2, reasons: ['voice-off', 'mode-off'] } },
    { key: 'activities.relayPractice', label: 'Relay Practice', type: 'boolean', value: true, activitySwitch: 'mode',
      activityAvailability: { active: 0, total: 1, reasons: ['voice-off'] } },
  ] });
  backend.settings.mockResolvedValue(data);
  const view = render(<AdminConfiguration routeArea="features" />);
  const relay = await view.findByRole('button', { name: 'Relay' });
  expect(view.getByText('Voice is off on this instance')).toBeTruthy();
  expect((view.getByRole('switch', { name: 'Allow Relay' }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(relay);
  expect(view.getByText('Unavailable: Voice is off on this instance')).toBeTruthy();
  fireEvent.click(view.getByRole('switch', { name: 'Relay Practice' }));
  view.rerender(<AdminConfiguration routeArea="general" />);
  expect(await view.findByLabelText('Instance name')).toBeTruthy();
  expect(view.getByText('1 unsaved change')).toBeTruthy();
  view.rerender(<AdminConfiguration routeArea="activities" />);
  const reopened = await view.findByRole('button', { name: 'Relay' });
  fireEvent.click(reopened);
  expect((view.getByRole('switch', { name: 'Relay Practice' }) as HTMLInputElement).checked).toBe(false);
});

describe('Community and messaging settings', () => {
  const keys = [
    ['messaging.mentionEveryone', '@everyone mentions', true],
    ['features.personalSpaces', 'Personal Spaces', false],
    ['voice.dmVideo', 'One-to-one DM video calls', false],
  ] as const;
  const withFeatures = () => {
    const data = fixture();
    data.categories.push({ id: 'features', label: 'Features', settings: keys.map(([key, label, value]) => ({
      key, label, type: 'boolean', value, source: 'default',
    })) });
    return data;
  };

  it('saves and resets only the chosen feature and finds them above Activities', async () => {
    let data = withFeatures();
    const settings = () => data.categories.find(row => row.id === 'features')!.settings;
    backend.settings.mockResolvedValue(data);
    backend.saveSetting.mockImplementation(async (key, value) => {
      data = structuredClone(data);
      Object.assign(settings().find(row => row.key === key)!, { value, source: 'instance' });
      return data;
    });
    backend.resetSetting.mockImplementation(async key => {
      data = structuredClone(data);
      Object.assign(settings().find(row => row.key === key)!, {
        value: keys.find(row => row[0] === key)?.[2], source: 'default',
      });
      return data;
    });

    const view = render(<AdminConfiguration basic routeArea="features" />);
    const section = within(await view.findByRole('region', { name: 'Community and messaging' }));
    for (const [key, label, initial] of keys) {
      expect((section.getByRole('switch', { name: label }) as HTMLInputElement).checked).toBe(initial);
      expect(section.queryByRole('button', { name: 'Save ' + label.toLowerCase() })).toBeNull();
      fireEvent.click(section.getByRole('switch', { name: label }));
      fireEvent.click(section.getByRole('button', { name: 'Save ' + label.toLowerCase() }));
      await view.findByText(label + ' saved.');
      expect(backend.saveSetting).toHaveBeenLastCalledWith(key, !initial, false);
      fireEvent.click(section.getByRole('button', { name: 'Reset ' + label.toLowerCase() }));
      fireEvent.click(within(await view.findByRole('dialog')).getByRole('button', {name:'Reset setting'}));
      await view.findByText(label + ' reset.');
      expect(backend.resetSetting).toHaveBeenLastCalledWith(key);
      expect((section.getByRole('switch', { name: label }) as HTMLInputElement).checked).toBe(initial);
    }
    expect(settings().map(setting => setting.value)).toEqual([true, false, false]);
  });

  it('honors future explicit owners and deployment locks without exposing unreviewed values', async () => {
    const data = withFeatures();
    const entries = data.categories.at(-1)!.settings;
    Object.assign(entries[0]!, { locked: true, lockedReason: 'Managed by deployment' });
    Object.assign(entries[1]!, { type: 'string', value: 'unexpected-server-payload' });
    Object.assign(entries[2]!, { canonical: 'admin.voice', canonicalLabel: 'Voice and video' });
    backend.settings.mockResolvedValue(data);
    const view = render(<AdminConfiguration basic routeArea="features" />);
    const section = within(await view.findByRole('region', { name: 'Community and messaging' }));
    expect(section.queryAllByRole('switch')).toHaveLength(0);
    expect(section.getByText('Managed by deployment')).toBeTruthy();
    expect(section.queryByText('unexpected-server-payload')).toBeNull();
    expect(section.getByRole('link', { name: 'Manage in Voice and video' })).toBeTruthy();
    expect(backend.saveSetting).not.toHaveBeenCalled();
  });
});


describe('Limits and performance dashboard', () => {
  function performanceFixture() {
    const data = fixture();
    data.categories.push({ id: 'limits', label: 'Limits and performance', settings: [
      {key:'cpu.runtime_profile',label:'Resource profile',type:'string',allowed:['feather','core','performance'],value:'core',restartRequired:true},
      {key:'cpu.thread_count',label:'CPU thread count',type:'integer',value:8,min:0,max:128,restartRequired:true},
      {key:'cpu.multithreading',label:'Multithreading',type:'boolean',value:false,restartRequired:true},
      {key:'cpu.metrics_enabled',label:'Resource sampling',type:'boolean',value:true,restartRequired:true},
      {key:'cpu.not_reviewed',label:'Unreviewed performance control',type:'integer',value:8787},
    ] });
    return data;
  }
  it('allows reviewed settings, rejects invalid limits and reflects pending restart', async () => {
    const initial=performanceFixture(), saved=performanceFixture();
    saved.categories.at(-1)!.settings[1]!.value=96;
    saved.categories.at(-1)!.settings[1]!.pendingRestart=true;
    saved.status.pendingRestart=['cpu.thread_count'];
    backend.settings.mockResolvedValue(initial);
    backend.saveSetting.mockResolvedValue(saved);
    const view=render(<AdminConfiguration routeArea="limits" />);
    expect(await view.findByRole('combobox',{name:'Resource profile'})).toBeTruthy();
    expect(view.getByRole('switch',{name:'Multithreading'})).toBeTruthy();
    expect(view.getByRole('switch',{name:'Resource sampling'})).toBeTruthy();
    expect(view.queryByLabelText('Unreviewed performance control')).toBeNull();
    expect(view.container.textContent).not.toContain('8787');
    const thread=await view.findByRole('spinbutton',{name:'CPU thread count'});
    fireEvent.change(thread,{target:{value:'129'}});
    expect((view.getByRole('button',{name:'Save cpu thread count'}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(thread,{target:{value:'96'}});
    fireEvent.click(view.getByRole('button',{name:'Save cpu thread count'}));
    await waitFor(()=>expect(backend.saveSetting).toHaveBeenCalledWith('cpu.thread_count',96,false));
    await view.findByText('CPU thread count saved. Restart required for this change to take effect.');
    expect(view.getByText('Restart pending')).toBeTruthy();
  });
  it('fetches private metric snapshots automatically only in the selected area; distinguishes unavailable values', async()=>{
    backend.settings.mockResolvedValue(performanceFixture());
    backend.runtimeResources.mockResolvedValueOnce({running:true,sampleCount:1,
      runtime:{policy:{profile:'feather',cpuThreads:4,multithreadingRequested:true,claimRate:10,idleMinMs:1000,idleMaxMs:8000},cpuThreads:{mode:'multi',workerCount:2,active:1,queued:0,configuredThreads:4},workers:1,active:0,waiting:1,host:{effectiveCpuCount:4},counters:{claimQueries:10}},
      history:[{timestamp:'2026-12-23T12:00:00Z',rssBytes:83886080,cpuOneCorePercent:null,activeJobs:0}],secret:'never-show-runtime-secret'});
    backend.runtimeResources.mockRejectedValueOnce({status:404});
    const view=render(<AdminConfiguration />);
    const area=await view.findByRole('combobox',{name:'Configuration area'});
    expect(view.queryByRole('button',{name:'Refresh runtime'})).toBeNull();
    fireEvent.change(area,{target:{value:'limits'}});
    const refresh=await view.findByRole('button',{name:'Refresh runtime'});
    await view.findAllByText('80.0 MiB');
    expect(view.getByRole('region',{name:'Live resource graphs'})).toBeTruthy();
    expect(view.getByText('multi')).toBeTruthy();
    expect(view.getByText('CPU threads configured').nextElementSibling?.textContent).toBe('4');
    expect(view.getByText('CPU pool workers').nextElementSibling?.textContent).toBe('2');
    expect(view.getByText('Effective max claims / second').nextElementSibling?.textContent).toBe('10');
    expect(view.getAllByText('Not reported').length).toBeGreaterThan(0);
    expect(view.container.textContent).not.toContain('never-show-runtime-secret');
    expect(backend.runtimeResources).toHaveBeenCalledTimes(1);
    fireEvent.click(refresh);
    await view.findByText('Runtime metrics are not available on this backend version. Previous snapshot is shown below.');
    expect(backend.runtimeResources).toHaveBeenCalledTimes(2);
    fireEvent.change(area,{target:{value:'general'}});
    expect(view.queryByRole('button',{name:'Refresh runtime'})).toBeNull();
  });
});

it('stages performance boost without saving or changing custom budgets', async () => {
  const initial=fixture();
  initial.categories.push({id:'limits',label:'Performance',settings:[
    {key:'cpu.runtime_profile',label:'Resource profile',type:'string',allowed:['feather','core','performance'],value:'core',restartRequired:true},
    {key:'cpu.multithreading',label:'Multithread CPU work',type:'boolean',value:false,restartRequired:true},
    {key:'cpu.worker_count',label:'CPU worker count',type:'integer',value:3,min:0,max:256,restartRequired:true},
  ]});
  const saved=structuredClone(initial);
  saved.categories.at(-1)!.settings[0]!.value='performance';saved.categories.at(-1)!.settings[1]!.value=true;
  saved.status.pendingRestart=['cpu.runtime_profile','cpu.multithreading'];
  backend.settings.mockResolvedValue(initial);
  backend.runtimeResources.mockResolvedValue({history:[]});
  backend.saveSettings.mockResolvedValue({...saved,changed:['cpu.runtime_profile','cpu.multithreading']});
  const view=render(<AdminConfiguration observatory routeArea="limits"/>);
  fireEvent.click(await view.findByRole('button',{name:'Performance settings'}));
  fireEvent.click(view.getByRole('button',{name:'Stage performance boost'}));
  expect(backend.saveSettings).not.toHaveBeenCalled();
  expect(view.getByText('2 unsaved changes')).toBeTruthy();
  fireEvent.click(view.getByRole('button',{name:'Save all'}));
  const dialog=await view.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button',{name:/Confirm save/}));
  await waitFor(()=>expect(backend.saveSettings).toHaveBeenCalledWith({'cpu.runtime_profile':'performance','cpu.multithreading':true},true));
  expect((view.getByLabelText('CPU worker count') as HTMLInputElement).value).toBe('3');
});
