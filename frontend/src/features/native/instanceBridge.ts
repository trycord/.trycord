import { abortDeadline } from '../../platform/abortDeadline';

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

export type NativeProgressChannel = { onmessage: (event: unknown) => void };

function core() {
  const view = globalThis as typeof globalThis & {
    __TAURI__?: { core?: { invoke?: Invoke; Channel?: new () => NativeProgressChannel } };
  };
  return view.__TAURI__?.core;
}

function bridge(): Invoke | undefined {
  return core()?.invoke;
}

export function nativeProgressChannel(onmessage: NativeProgressChannel['onmessage']): NativeProgressChannel {
  const Channel = core()?.Channel;
  if (!Channel) throw new Error('Trycord’s native update channel is not connected.');
  const channel = new Channel();
  channel.onmessage = onmessage;
  return channel;
}

export function runningInNativeShell() {
  return typeof bridge() === 'function';
}

export function nativeInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const invoke = bridge();
  if (!invoke) return Promise.reject(new Error('The Trycord native shell is not connected.'));
  return invoke<T>(command, args);
}

export function requestNativeInstancePicker() {
  // Reload tears down the old gateway socket and keeps the two sessions apart.
  const destination = new URL('./index.html', document.baseURI);
  destination.hash = 'choose-instance';
  if (location.pathname === destination.pathname && location.search === destination.search) {
    history.replaceState(null, '', destination.href);
    location.reload();
  } else location.replace(destination.href);
}

export function instancePickerRequested() {
  return globalThis.location?.hash === '#choose-instance';
}

export function instanceConnectionOrigin() {
  if (!globalThis.location) return 'this native app';
  const address = new URL(location.href);
  return address.origin === 'null' ? address.protocol + '//' + address.host : address.origin;
}

export async function verifyNativeWebAccess(address: string, expectedId: string): Promise<void> {
  const deadline = abortDeadline(8000);
  try {
    let response: Response;
    try {
      response = await fetch(address + '/api/instance', {
        credentials: 'omit', redirect: 'error', cache: 'no-store',
        signal: deadline.signal, headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      });
    } catch {
      // The Rust probe verifies the instance; only the renderer can check its web access.
      throw new Error('Trycord answered, but sign-in is blocked from this app. Ask the operator to allow ' +
        instanceConnectionOrigin() + ' in CLIENT_ORIGIN.');
    }
    if (!response.ok) throw new Error('The instance rejected its web connection. The app did not switch.');
    const publicInfo = await response.json() as { instanceId?: string };
    if (publicInfo.instanceId !== expectedId) {
      throw new Error('The app received a different instance identity. The app did not switch.');
    }
  } finally {
    deadline.close();
  }
}


// Account terms, instance docs and other web links belong in the system
// browser, never in the webview that has the native commands and session.
export function installNativeExternalLinks() {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !event.isTrusted || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || link.hasAttribute('download')) return;
    let target: URL;
    try { target = new URL(link.href, location.href); } catch { return; }
    if (!['https:', 'http:'].includes(target.protocol) ||
      (target.protocol === location.protocol && target.host === location.host)) return;
    event.preventDefault();
    void nativeInvoke('native_open_link', { href: target.href }).catch(() => {
      // If the device has no browser, keep the application in its trusted UI.
    });
  });
}
