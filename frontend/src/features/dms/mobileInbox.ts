import { request, type DmSummary } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { session } from '../../platform/session';
import { conversationName } from './preview';
import { navigate } from '../../platform/router';

let owner = '';
let generation = 0;
let scroll = 0;
let inboxQuery = '';
let returnTarget: string | null = null;
const marker = 'trycordDmInbox';
const scope = () => {
  const account = session.get();
  const next = account.status === 'signed-in' && account.user ? JSON.stringify([backendUrl(), account.user.id]) : '';
  if (next !== owner) { owner = next; generation++; scroll = 0; inboxQuery = ''; returnTarget = null; }
  return owner;
};
session.subscribe(scope);

export function openMobileDm(id: string, top: number, query = '') {
  const identity = scope();
  if (identity) { scroll = top; inboxQuery = query; returnTarget = id; }
  navigate('/dms/' + encodeURIComponent(id));
  if (identity) window.history.replaceState({ ...window.history.state, [marker]: generation }, '');
}

export function mobileDmInboxQuery() {
  return scope() ? inboxQuery : '';
}

export function matchesInboxConversation(dm: DmSummary, query: string): boolean {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const names = [conversationName(dm), dm.peer?.username].filter(Boolean).join(' ').toLocaleLowerCase();
  return terms.every(term => names.includes(term.replace(/^@/, '')));
}

export function mobileDmInboxPosition() {
  return scope() ? scroll : 0;
}

export function takeMobileDmReturnTarget() {
  if (!scope()) return null;
  const target = returnTarget;
  returnTarget = null;
  return target;
}

export function backToDmInbox() {
  const identity = scope();
  if (identity && window.history.state?.[marker] === generation) window.history.back();
  else navigate('/dms', { replace: true });
}

export function dmPreviewTime(raw?: string): { dateTime: string; label: string; full: string } | null {
  if (!raw) return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.valueOf())) return null;
  const today = new Date();
  const label = date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(undefined, today.getFullYear() === date.getFullYear()
      ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  return { dateTime: date.toISOString(), label, full: date.toLocaleString() };
}

export type DmPreferences = { pinned: boolean; muted: boolean };
export type MobileDmSummary = DmSummary & Partial<DmPreferences> & { avatarUrl?: string | null };
export function supportsDmPreferences(dm: MobileDmSummary): dm is DmSummary & DmPreferences {
  return typeof dm.pinned === 'boolean' && typeof dm.muted === 'boolean';
}
export async function saveDmPreferences(id: string, change: Partial<DmPreferences>) {
  const saved = await request<DmPreferences>('PATCH', '/api/dms/' + encodeURIComponent(id) + '/preferences', { body: change });
  if (typeof saved?.pinned !== 'boolean' || typeof saved?.muted !== 'boolean') throw new Error('Trycord couldn’t confirm the change.');
  return saved;
}

// Older WebKit MediaQueryList exposes only addListener/removeListener.
export function watchMobileDmWidth(media: MediaQueryList, update: (matches: boolean) => void): () => void {
  const change = () => update(media.matches);
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }
  media.addListener?.(change);
  return () => media.removeListener?.(change);
}
