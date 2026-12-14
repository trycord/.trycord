import { useEffect, useState } from 'react';
import { backendUrl } from '../../platform/config';
import { session } from '../../platform/session';

// Drafts can contain private text. Keep them in this tab's memory only, and
// drop them when the signed-in identity changes. Never sync or persist them.
type Draft = { text: string; nonce?: string };
const drafts = new Map<string, Draft>();
const confirmations = new Map<string, Set<(owner: string) => void>>();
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

export function useConversationDraft(kind: 'channel' | 'dm' | 'thread', scope: string) {
  const owner = currentIdentity();
  const key = JSON.stringify([kind, scope]);
  const [draft, setText] = useState(() => syncIdentity() ? drafts.get(key)?.text || '' : '');
  useEffect(() => {
    const listeners = confirmations.get(key) ?? new Set();
    function refresh(confirmedOwner: string) {
      if (confirmedOwner === owner && owner === syncIdentity()) setText(drafts.get(key)?.text || '');
    }
    listeners.add(refresh);
    confirmations.set(key, listeners);
    // A previous mount may have finished sending while this one was opening.
    refresh(owner);
    return () => {
      listeners.delete(refresh);
      if (!listeners.size) confirmations.delete(key);
    };
  }, [key, owner]);
  function update(value: string) {
    if (owner && syncIdentity() === owner) {
      const previous = drafts.get(key);
      drafts.delete(key);
      if (value) drafts.set(key, {
        text: value,
        nonce: previous?.text.trim() === value.trim() ? previous?.nonce : undefined,
      });
      // Bound the number of open drafts, not the length of a user's message.
      if (drafts.size > 64) drafts.delete(drafts.keys().next().value!);
    }
    setText(value);
  }
  function nonceForSend(content: string): string | null {
    if (!owner || syncIdentity() !== owner) return null;
    const current = drafts.get(key);
    if (!current || current.text.trim() !== content) return null;
    // Keep the same request identity for an explicit retry of this draft,
    // including after an in-app navigation. The server scopes it to this chat
    // and author. Never derive it from the message or persist it on disk.
    current.nonce ??= Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    return current.nonce;
  }
  function clearIfSent(content: string, nonce: string) {
    if (!owner || syncIdentity() !== owner) return;
    const current = drafts.get(key);
    if (current?.nonce === nonce && current.text.trim() === content) {
      drafts.delete(key);
      confirmations.get(key)?.forEach(listener => listener(owner));
    }
  }
  function isCurrentDraftOwner() {
    return !!owner && syncIdentity() === owner;
  }
  return { draft, update, nonceForSend, clearIfSent, isCurrentDraftOwner };
}
