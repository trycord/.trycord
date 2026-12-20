// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectionSelector, instanceSignIn } from '../../src/features/connection/ConnectionSelector';
import { loadStaticConfig, resetStaticConfigForTests } from '../../src/platform/config';
import { readToken, writeToken } from '../../src/platform/token';

afterEach(() => {
  cleanup(); resetStaticConfigForTests(); window.localStorage.clear();
  document.querySelector('#trycord-hosted-endpoints')?.remove();
});

describe('authentication instance selection', () => {
  it('accepts only bare HTTPS web origins and local HTTP, without credentials or URL paths', () => {
    expect(instanceSignIn('https://chat.example.test:8443/')).toBe('https://chat.example.test:8443/login');
    expect(instanceSignIn('http://127.0.0.1:8000')).toBe('http://127.0.0.1:8000/login');
    for (const bad of ['javascript:alert(1)', '//attack.example', 'http://chat.example.test', 'https://x.test/app',
      'https://x.test/#key', 'https://x.test/?', 'https://alice:pw@x.test', 'https://x.test\\@other.test']) {
      expect(instanceSignIn(bad)).toBeNull();
    }
  });

  it('offers an explicit link to the new origin without changing the saved connection', () => {
    render(<ConnectionSelector />);
    fireEvent.click(screen.getByText('Switch instance', { exact: false }));
    fireEvent.change(screen.getByLabelText('Instance address'), { target: { value: 'https://club.example.test' } });
    const link = screen.getByRole('link', { name: 'Open club.example.test sign-in' });
    expect(link.getAttribute('href')).toBe('https://club.example.test/login');
    expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(localStorage.getItem('trycord.backendUrl')).toBeNull();
  });

  it.each([false, true])('collapses the sign-in picker by default and offers a custom URL (hosted=%s)', async (hosted) => {
    if (hosted) {
      const config = document.createElement('script');
      config.id = 'trycord-hosted-endpoints';
      config.type = 'application/json';
      config.textContent = JSON.stringify({ connectionSelector: true, backendUrl: 'https://api.example.test',
        fallbackUrls: ['https://backup.example.test'] });
      document.body.append(config);
      await loadStaticConfig();
    }
    const view = render(<ConnectionSelector placement="sign-in" />);
    const summary = screen.getByText('Connecting to another instance?');
    expect(summary.closest('details')?.open).toBe(false);
    fireEvent.click(summary);
    expect(summary.closest('details')?.open).toBe(true);
    const input = screen.getByLabelText('Instance URL');
    fireEvent.change(input, { target: { value: 'https://example.test/?password=abc' } });
    fireEvent.blur(input);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('link', {name: /open .* sign-in/i})).toBeNull();
    fireEvent.change(input, { target: { value: 'https://club.example.test' } });
    const destination = screen.getByRole('link', { name: 'Open club.example.test sign-in' });
    expect(destination.getAttribute('href')).toBe('https://club.example.test/login');
    expect(destination.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(localStorage.getItem('trycord.backendUrl')).toBeNull();
    expect(screen.queryByRole('combobox', { name: /connection endpoint/i }) !== null).toBe(hosted);
    view.rerender(<ConnectionSelector placement="sign-in" disabled />);
    expect(screen.queryByRole('link', { name: 'Open club.example.test sign-in' })).toBeNull();
  });

  it('uses the hosted configuration embedded in the application document and hides switching with a token', async () => {
    const config = document.createElement('script');
    config.id = 'trycord-hosted-endpoints';
    config.type = 'application/json';
    config.textContent = JSON.stringify({ connectionSelector: true, backendUrl: 'https://api.example.test',
      fallbackUrls: ['https://backup.example.test', 'http://insecure.example.test'] });
    document.body.append(config);
    const remoteConfig = vi.fn();
    await loadStaticConfig(remoteConfig);
    expect(remoteConfig).not.toHaveBeenCalled();
    const view = render(<ConnectionSelector />);
    expect(screen.getByRole('option', { name: 'api.example.test (primary)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'backup.example.test (backup)' })).toBeTruthy();
    expect(screen.queryByText('Switch instance', { exact: false })).toBeNull();
    writeToken('synthetic-token');
    view.rerender(<ConnectionSelector />);
    expect(screen.queryByRole('combobox')).toBeNull();

    view.rerender(<ConnectionSelector recoveringSession />);
    const picker = screen.getByRole('combobox', { name: /connection endpoint/i });
    expect(picker).toBeTruthy();
    fireEvent.change(picker, { target: { value: 'https://backup.example.test' } });
    expect(localStorage.getItem('trycord.backendUrl')).toBe('https://backup.example.test');
    expect(readToken('https://backup.example.test')).toBeNull();
    expect(readToken('https://api.example.test')).toBe('synthetic-token');
  });
});
