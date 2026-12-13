// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../src/platform/api';
import { AdminMailSettings } from '../../src/screens/AdminMailSettings';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const field = (key: string, label: string, value: string | number | undefined, rest = {}) => ({ key: 'mail.' + key, label, value, type: 'string', ...rest });
const smtp = field('smtpHost', 'Host', 'relay.example.test');
const apiEndpoint = field('apiEndpoint', 'Endpoint URL', '');
const apiKey = field('apiKey', 'API key', undefined, { type: 'secret', secret: true });
const header = field('apiAuthHeader', 'Auth header', 'Authorization');
const deo = field('deomailApiKey', 'DeoMail API key', 'SHOULD-NEVER-RENDER', { type: 'secret', secret: true, source: 'environment', set: true });
const resend = field('resendApiKey', 'Resend API key', 'SHOULD-NEVER-RENDER', { type: 'secret', secret: true, set: true });
const registry = [
  { mode: 'disabled', label: 'Off', summary: 'Off', settings: [], secrets: [] },
  { mode: 'smtp', label: 'SMTP', summary: 'Relay', settings: [smtp], secrets: [] },
  { mode: 'api', label: 'Custom HTTP API', summary: 'API', settings: [apiEndpoint, apiKey, header], secrets: [apiKey.key] },
  { mode: 'deomail', label: 'DeoMail', summary: 'DeoMail', settings: [deo], secrets: [deo.key] },
  { mode: 'resend', label: 'Resend', summary: 'Resend', settings: [resend], secrets: [resend.key] },
];
const anyButton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
async function openChecks() {
  fireEvent.click(await screen.findByRole('button', { name: 'Delivery checks' }));
}
function mount(initial = 'disabled', desired = initial, problems: string[] = [], modern = true) {
  let mode = initial;
  const call = vi.spyOn(api, 'request').mockImplementation(async (method, path) => {
    if (method === 'PUT') { mode = desired; return { ok: true } as never; }
    if (method === 'POST' && path.endsWith('/test')) return { ok: true, delivered: mode !== 'smtp' } as never;
    if (method === 'POST') return { mode, ok: false, problems, status: { ready: false } } as never;
    if (path === '/api/admin/settings') return { categories: [{ id: 'mail', settings: [
      field('mode', 'Delivery mode', mode), field('from', 'From address', 'Trycord <mail@example.test>'),
      smtp, apiEndpoint, apiKey, header, deo, resend,
    ] }] } as never;
    return { current: mode, providers: registry, validation: { ok: true }, status: { ready: true },
      capabilities: modern ? { testExpectedMode: true } : undefined } as never;
  });
  const result = render(<AdminMailSettings />);
  return { ...result, call };
}

describe('mail administration', () => {
  it('only shows fields for the chosen registered provider, including locked secret metadata', async () => {
    const { call, container } = mount();
    expect(await screen.findByText('Mail delivery is off')).toBeTruthy();
    expect(screen.queryByLabelText('From address')).toBeNull();
    fireEvent.click(anyButton('SMTP'));
    expect(screen.getByLabelText('Host')).toBeTruthy();
    expect(screen.queryByLabelText('API key')).toBeNull();
    fireEvent.click(anyButton('Custom HTTP API'));
    expect(screen.getByLabelText('Endpoint URL')).toBeTruthy();
    expect(screen.queryByLabelText('Host')).toBeNull();
    expect(screen.getByText('Authentication and JSON field mapping').parentElement!.hasAttribute('open')).toBe(false);
    fireEvent.click(anyButton('DeoMail'));
    expect(screen.getByText('Managed by the deployment. It cannot be changed here.')).toBeTruthy();
    expect(container.querySelector('input[type=password]')).toBeNull();
    expect(screen.queryByText(/SHOULD-NEVER-RENDER/)).toBeNull();
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  });

  it('keeps an existing credential when blank and saves only the chosen provider when confirmed', async () => {
    const { call } = mount('disabled', 'resend');
    fireEvent.click(await screen.findByRole('button', { name: 'Resend' }));
    expect((screen.getByLabelText('Resend API key') as HTMLInputElement).value).toBe('');
    fireEvent.click(anyButton('Save mail settings'));
    const dialog = screen.getByRole('dialog');
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply changes' }));
    await screen.findByText('Mail settings saved. No email was sent.');
    expect(call.mock.calls.filter(([method]) => method === 'PUT')).toEqual([
      ['PUT', '/api/admin/settings', { body: { 'mail.mode': 'resend', __confirm: true } }],
    ]);
  });

  it('only sends a credential typed through an explicit save and clears it after success', async () => {
    const { call } = mount('resend');
    const input = await screen.findByLabelText('Resend API key') as HTMLInputElement;
    expect(input.type).toBe('password');
    fireEvent.change(input, { target: { value: 'sample-replacement-key' } });
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
    fireEvent.click(anyButton('Save mail settings'));
    await screen.findByText('Mail settings saved. No email was sent.');
    expect(input.value).toBe('');
    expect(call.mock.calls.filter(([method]) => method === 'PUT')).toEqual([
      ['PUT', '/api/admin/settings', { body: { 'mail.resendApiKey': 'sample-replacement-key' } }],
    ]);
  });

  it('validates server-side settings only and renders reported problems without a test send', async () => {
    const { call } = mount('smtp', 'smtp', ['SMTP host is required.']);
    await openChecks();
    fireEvent.click(await screen.findByRole('button', { name: 'Validate saved configuration' }));
    expect(await screen.findByText('SMTP host is required.')).toBeTruthy();
    expect(screen.getByText('Needs attention')).toBeTruthy();
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([['POST', '/api/admin/mail/validate']]);
    expect(screen.queryByText('Send a test email')).toBeNull();
  });
  it('only contacts the saved provider after confirming the exact test recipient', async () => {
    const { call } = mount('resend');
    await openChecks();
    fireEvent.click(await screen.findByText('Send a test email'));
    fireEvent.change(screen.getByLabelText('Test recipient'), { target: { value: 'local@example.test' } });
    fireEvent.click(anyButton('Review test email'));
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([]);
    fireEvent.click(anyButton('Cancel'));
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([]);
    fireEvent.click(anyButton('Review test email'));
    expect(within(screen.getByRole('dialog')).getByText('local@example.test')).toBeTruthy();
    fireEvent.click(anyButton('Send test email'));
    await screen.findByText(/Inbox delivery is not confirmed/);
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([
      ['POST', '/api/admin/mail/test', { body: { to: 'local@example.test', expectedMode: 'resend' } }],
    ]);
  });
  it('keeps unsaved provider fields when switching to checks and does not let the draft run', async () => {
    const { call } = mount('smtp');
    fireEvent.change(await screen.findByLabelText('Host'), { target: { value: 'another-relay.example.test' } });
    await openChecks();
    expect(screen.queryByLabelText('Host')).toBeNull();
    expect(anyButton('Validate saved configuration').disabled).toBe(true);
    expect(screen.queryByText('Check SMTP connection')).toBeNull();
    fireEvent.click(anyButton('Provider settings'));
    expect((screen.getByLabelText('Host') as HTMLInputElement).value).toBe('another-relay.example.test');
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  });

  it('only verifies the SMTP connection, without a test recipient or sent-email claim', async () => {
    const { call } = mount('smtp');
    await openChecks();
    fireEvent.click(await screen.findByText('Check SMTP connection'));
    expect(screen.queryByLabelText('Test recipient')).toBeNull();
    fireEvent.click(anyButton('Review connection check'));
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([]);
    fireEvent.click(anyButton('Check connection'));
    await screen.findByText('The SMTP relay accepted the connection. No test email was sent.');
    expect(call.mock.calls.filter(([method]) => method === 'POST')).toEqual([
      ['POST', '/api/admin/mail/test', { body: { expectedMode: 'smtp' } }],
    ]);
  });

  it('lets older backends expose validation without offering an unguarded provider test', async () => {
    const { call } = mount('smtp', 'smtp', [], false);
    await openChecks();
    expect(await screen.findByText('Update the instance to enable provider test actions here.')).toBeTruthy();
    expect(screen.queryByText('Check SMTP connection')).toBeNull();
    expect(anyButton('Validate saved configuration').disabled).toBe(false);
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  });

});

describe('Basic mail presentation', () => {
  it('uses the single credential editor without removing the existing Advanced mail form', async () => {
    const { call, rerender } = mount('resend');
    await screen.findByLabelText('Resend API key');
    rerender(<AdminMailSettings credentialsAvailable />);
    expect(screen.queryByLabelText('Resend API key')).toBeNull();
    expect(screen.getByRole('link', { name: 'Replace credential in Service credentials' }).getAttribute('href'))
      .toBe('/admin/credentials/mail?edit=mail.resendApiKey');
    expect(call.mock.calls.every(([method]) => method === 'GET')).toBe(true);
    rerender(<AdminMailSettings />);
    expect((await screen.findByLabelText('Resend API key') as HTMLInputElement).type).toBe('password');
  });
});
