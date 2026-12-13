import { backendUrl } from '../../platform/config';
import { session } from '../../platform/session';

// The gateway only publishes to subscribed DM sockets. Another tab may be
// looking at the inbox rather than that DM. This browser-only signal sends no
// message IDs, contents, credentials, or read counts; the inbox asks the
// authoritative API again using its own current session.
const topic = 'trycord:inbox-refresh';
function scope() {
  const account = session.get().user?.id;
  return account ? JSON.stringify([backendUrl(), account]) : null;
}

export function notifyInboxChanged() {
  const key = scope();
  if (!key || typeof BroadcastChannel !== 'function') return;
  const channel = new BroadcastChannel(topic);
  try { channel.postMessage(key); } finally { channel.close(); }
}

export function onInboxChanged(refresh: () => void): () => void {
  if (typeof BroadcastChannel !== 'function') return () => {};
  const channel = new BroadcastChannel(topic);
  channel.onmessage = (event) => {
    const key = scope();
    if (key && key === event.data) refresh();
  };
  return () => channel.close();
}
