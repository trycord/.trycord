import { useState } from 'react';
import { backendUrl } from '../../platform/config';
import { session } from '../../platform/session';

// Drafts can contain private text. Keep them in this tab's memory only, and
// drop them when the signed-in identity changes. Never sync or persist them.
const drafts = new Map<string, string>();
let identity = '';
function currentIdentity() {
  const state = session.get();
  return state.status === 'signed-in' && state.user ? JSON.stringify([backendUrl(), state.user.id]) : '';
}
function syncIdentity() {
  const next = currentIdentity();
  if (next !== identity) { drafts.clear(); identity = next; }
  return identity;
}
session.subscribe(syncIdentity);

export function useConversationDraft(kind: 'channel' | 'dm', scope: string) {
  const owner = currentIdentity();
  const key = JSON.stringify([kind, scope]);
  const [draft, setText] = useState(() => syncIdentity() ? drafts.get(key) || '' : '');
  function update(value: string) {
    if (owner && syncIdentity() === owner) {
      drafts.delete(key);
      if (value) drafts.set(key, value);
      // Bound the number of open drafts, not the length of a user's message.
      if (drafts.size > 64) drafts.delete(drafts.keys().next().value!);
    }
    setText(value);
  }
  function clearIfSent(content: string) {
    if (!owner || syncIdentity() !== owner) return;
    if (drafts.get(key)?.trim() === content) {
      drafts.delete(key);
      setText(current => current.trim() === content ? '' : current);
    }
  }
  return { draft, update, clearIfSent };
}
