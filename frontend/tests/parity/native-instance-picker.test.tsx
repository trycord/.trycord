// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NativeInstanceGate } from '../../src/features/native/NativeInstanceGate';

const official = 'https://trycord-api.wispbyte.app';
const custom = 'https://chat.example.com';
const config = 'trycord.backendUrl';

function shell(selected: string | null = null) {
  const invoke = vi.fn(async (command: string, args?: { address: string }) => {
    switch (command) {
      case 'native_selected_instance': return selected;
      case 'native_official_instance': return official;
      case 'native_validate_instance': return args!.address;
      case 'native_probe_instance': return { name: 'Test instance', instanceId: 'probe-one' };
      case 'native_save_instance': return args!.address;
      default: throw new Error('Unsupported native command');
    }
  });
  vi.stubGlobal('__TAURI__', { core: { invoke } });
  return invoke;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('native instance before sign-in', () => {
  it('probes without credentials, then pins the selected origin before mounting auth', async () => {
    const invoke = shell();
    const publicFetch = vi.fn(async () => ({
      ok: true, json: async () => ({ instanceId: 'probe-one' }),
    }));
    vi.stubGlobal('fetch', publicFetch);
    render(<NativeInstanceGate><span>Auth is mounted</span></NativeInstanceGate>);
    await screen.findByRole('heading', { name: 'Choose your instance' });
    expect(screen.queryByText('Auth is mounted')).toBeNull();
    fireEvent.change(screen.getByLabelText('Self-hosted server address'), { target: { value: custom } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect to this instance' }));
    expect(await screen.findByText('Auth is mounted')).toBeTruthy();
    expect(localStorage.getItem(config)).toBe(custom);
    expect(invoke).toHaveBeenCalledWith('native_probe_instance', { address: custom });
    expect(invoke).toHaveBeenCalledWith('native_save_instance', { address: custom });
    expect(publicFetch).toHaveBeenCalledWith(custom + '/api/instance', expect.objectContaining({
      credentials: 'omit', redirect: 'error',
    }));
  });

  it('rejects a mismatched or blocked web reply, leaving the old pin untouched', async () => {
    const invoke = shell();
    localStorage.setItem(config, custom);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Fetch blocked'); }));
    render(<NativeInstanceGate><span>Auth is mounted</span></NativeInstanceGate>);
    fireEvent.click(await screen.findByRole('button', { name: 'Trycord Official' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('CLIENT_ORIGIN'));
    expect(localStorage.getItem(config)).toBe(custom);
    expect(invoke.mock.calls.map(([command]) => command)).not.toContain('native_save_instance');
    expect(screen.queryByText('Auth is mounted')).toBeNull();
  });

  it('restores a prior native selection before auth looks up its session', async () => {
    shell(custom);
    localStorage.setItem(config, official);
    render(<NativeInstanceGate><span>Auth is mounted</span></NativeInstanceGate>);
    expect(await screen.findByText('Auth is mounted')).toBeTruthy();
    expect(localStorage.getItem(config)).toBe(custom);
  });
});
