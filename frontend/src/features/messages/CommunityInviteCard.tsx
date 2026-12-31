import { useEffect, useRef, useState } from 'react';
import { PagesApi, communityRoute, type CommunityInvitePreview } from '../../platform/pagesApi';
import { mediaUrl } from '../../platform/legacy';
import { loadPlaces } from '../../platform/places';
import { navigate, routeHref } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { ApiError } from '../../platform/api';
import './community-invite-card.css';

// The backend marker must agree with the exact current app origin and mount.
export function localInviteCode(raw: string, origin = window.location.origin, prefix = routeHref('/invite/')): string | null {
  try {
    const url = new URL(raw);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash || !url.pathname.startsWith(prefix)) return null;
    const code = url.pathname.slice(prefix.length);
    return /^[a-z\d][a-z\d-]{1,22}[a-z\d]$/i.test(code) ? code.toUpperCase() : null;
  } catch { return null; }
}

function IdentityImage({ address, label, className }: { address?: string | null; label: string; className: string }) {
  const [value, setValue] = useState<{ address: string; url: string }>();
  const safe = typeof address === 'string' && /^\/api\/servers\/media\/sv-[a-zA-Z0-9_-]+$/.test(address);
  useEffect(() => {
    if (!safe || !address) return;
    let live = true;
    void mediaUrl(address).then(url => { if (live && url?.startsWith('blob:')) setValue({ address, url }); }).catch(() => {});
    return () => { live = false; };
  }, [address, safe]);
  return value && value.address === address && safe ? <img className={className} src={value.url} alt={label} loading="lazy" onError={() => setValue(undefined)} /> : null;
}

const closed: Record<string, string> = { revoked: 'Invite revoked', expired: 'Invite expired', exhausted: 'Invite used up', invalid: 'Invitation not found' };
const count = (value: unknown) => typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
function countLabel(value: unknown, noun: string) {
  const n = count(value);
  return Number.isSafeInteger(n) && n >= 0 ? `${n.toLocaleString()} ${noun}${noun === 'member' && n !== 1 ? 's' : ''}` : null;
}
export function CommunityInviteCard({ code }: { code: string }) {
  const account = useStore(session);
  return account.status === 'signed-in' && account.user ? <SignedInCard key={account.user.id + ':' + code} code={code} /> : null;
}
function SignedInCard({ code }: { code: string }) {
  const [preview, setPreview] = useState<CommunityInvitePreview>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const active = useRef(false);
  const ownerId = session.get().user?.id;
  const href = routeHref('/invite/' + encodeURIComponent(code));
  useEffect(() => {
    const c = new AbortController();
    setPreview(undefined); setProblem(undefined);
    PagesApi.invitePreview(code, c.signal).then(p => { if (!c.signal.aborted) setPreview(p); }, error => {
      if (!c.signal.aborted) setProblem(error instanceof ApiError && error.code === 'INVITE_INVALID' ? closed.invalid : 'Preview unavailable');
    });
    return () => c.abort();
  }, [code, reload]);
  const state = preview?.invite?.state;
  const server = state === 'valid' ? preview?.server : null;
  async function join() {
    if (!server || active.current) return;
    if (server.is_member) { navigate(communityRoute(server.id)); return; }
    active.current = true; setBusy(true); setProblem(undefined);
    try {
      const answer = await PagesApi.acceptInvite(code);
      if (session.get().user?.id !== ownerId) return;
      const id = answer.serverId || answer.server?.id || answer.id;
      if (!id) throw new Error('Trycord did not return a community address.');
      void loadPlaces(true); navigate(communityRoute(id));
    } catch (error) {
      if (session.get().user?.id !== ownerId) return;
      const kind = error instanceof ApiError ? error.code : '';
      if (kind === 'ALREADY_MEMBER') { void loadPlaces(true); navigate(communityRoute(server.id)); return; }
      if (['INVITE_INVALID','INVITE_REVOKED','INVITE_EXPIRED','INVITE_EXHAUSTED'].includes(kind)) {
        setPreview(undefined); setProblem(closed[kind.slice(7).toLowerCase()] || closed.invalid);
      } else setProblem(kind === 'EMAIL_NOT_VERIFIED' ? 'Verify your email before joining.' : 'Unable to join. Try again or open the invitation.');
    } finally { active.current = false; setBusy(false); }
  }
  const members = countLabel(server?.member_count, 'member'), online = countLabel(server?.online_count, 'online');
  const date = server?.created_at ? new Date(server.created_at) : null;
  return <article className="tc-community-invite" aria-label="Community invitation">
    {server ? <><div className="tc-invite-banner"><IdentityImage address={server.banner_url} label="" className="tc-invite-banner-img" /></div>
      <div className="tc-invite-body"><div className="tc-invite-icon" aria-hidden="true"><span>{server.name.slice(0, 2).toUpperCase()}</span><IdentityImage address={server.icon_url} label="" className="tc-invite-icon-img" /></div>
      <div className="tc-invite-kicker">TRYCORD COMMUNITY</div><h3>{server.name}</h3>
      <div className="tc-invite-counts">{online ? <span className="tc-invite-online">{online}</span> : null}{members ? <span className="tc-invite-members">{members}</span> : null}</div>
      {date && !Number.isNaN(date.getTime()) ? <div className="tc-invite-date">Est. {date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</div> : null}
      {server.description ? <p>{server.description}</p> : null}
      {problem ? <p role="status">{problem}</p> : null}
      <button type="button" className="tc-invite-join" disabled={busy} onClick={() => void join()}>{busy ? 'Joining…' : server.is_member ? 'Open community' : 'Join community'}</button>
      <div className="tc-invite-footer"><a href={href} className="tc-invite-review">View invitation</a><button type="button" className="tc-invite-refresh" disabled={busy} onClick={() => setReload(x => x + 1)}>Refresh</button></div></div></> : <div className="tc-invite-body"><div className="tc-invite-kicker">TRYCORD INVITATION</div><p role="status">{problem || (state ? closed[state] || closed.invalid : 'Checking invitation…')}</p>
      {problem === 'Preview unavailable' ? <button type="button" onClick={() => setReload(x => x + 1)}>Retry</button> : null}
      <a href={href} className="tc-invite-review">View invitation</a></div>}
  </article>;
}
