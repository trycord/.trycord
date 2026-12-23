import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../platform/api';
import { createPortal } from 'react-dom';
import { navigate, routeHref } from '../../platform/router';
import { ANNOUNCEMENT_CHANGED, startAnnouncementBanner } from '../../../packages/announcement-banner.js';
import '../../../packages/announcement-surfaces.css';
import { Dialog } from '../../ui/overlays';
import { Button, Notice, TextField } from '../../ui/primitives';
import { AnnouncementApi, safeInstancePath, type Announcement, type AnnouncementLevel } from './api';
import { ConfirmRemoval, LoadFailure, SurfaceHeader, displayDate, errorText, useResource } from './shared';
import './account-surfaces.css';

const LEVEL_LABELS: Record<AnnouncementLevel, string> = { info: 'Information', warning: 'Warning', critical: 'Critical' };
const APP_ONLY_PATH = /^\/(?:admin|c|collections|developer|dms|extensions|federation|friends|home|invite|menu|notifications|search|server[s]?|settings|users|you)(?:[/?#]|$)/;

function localDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return '';
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function AnnouncementEditor({ entry, onClose, onDone }: { entry: Announcement | null; onClose: () => void; onDone: () => void }) {
  const [body, setBody] = useState(entry?.body ?? '');
  const [level, setLevel] = useState<AnnouncementLevel>(entry?.level ?? 'info');
  const [href, setHref] = useState(entry?.linkHref ?? '');
  const [label, setLabel] = useState(entry?.linkLabel ?? '');
  const [expiry, setExpiry] = useState(localDateTime(entry?.expiresAt));
  const [homepage, setHomepage] = useState(entry?.showOnHomepage === true);
  const capability = useResource(AnnouncementApi.capabilities);
  const publicSupported = capability.value?.showOnHomepage === true;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !body.trim()) return;
    const linkHref = safeInstancePath(href.trim());
    if (href.trim() && !linkHref) { setError('Use a same-instance path, for example /changelog.'); return; }
    const end = expiry ? new Date(expiry) : null;
    if (end && !Number.isFinite(end.valueOf())) { setError('Choose a valid expiration date and time.'); return; }
    setBusy(true);
    setError(null);
    try {
      if (homepage && !publicSupported) throw new Error('Public homepage publishing is unavailable on this backend.');
      const draft = { body: body.trim(), level, linkHref, linkLabel: linkHref ? label.trim() || null : null, expiresAt: end?.toISOString() ?? null, ...(publicSupported ? { showOnHomepage: homepage } : {}) };
      const saved = entry ? await AnnouncementApi.update(entry.id, draft) : await AnnouncementApi.create(draft);
      if (homepage && saved.showOnHomepage !== true) throw new Error('The backend did not confirm public publishing. Check the saved announcement.');
      notifyAnnouncementsChanged();
      onDone();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  return <Dialog open title={entry ? 'Edit announcement' : 'New announcement'} onClose={close}>
    <form className="tb-account-stack" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      <label className="ui-field">
        <span className="ui-field-label">Announcement text</span>
        <textarea className="ui-input tb-account-textarea" rows={4} maxLength={500}
          value={body} onChange={(event) => setBody(event.target.value)} required />
        <span className="ui-field-note">{body.length}/500 characters</span>
      </label>
      <label className="ui-field"><span className="ui-field-label">Severity</span>
        <select className="ui-input" value={level} onChange={(event) => setLevel(event.target.value as AnnouncementLevel)}>
          {Object.entries(LEVEL_LABELS).map(([key, text]) => <option value={key} key={key}>{text}</option>)}
        </select>
      </label>
      <TextField label="Link path (optional)" value={href} placeholder="/changelog" maxLength={512} onChange={(event) => setHref(event.target.value)} />
      {href.trim() ? <TextField label="Link label (optional)" value={label} maxLength={64} onChange={(event) => setLabel(event.target.value)} /> : null}
      <TextField label="Expires at (optional)" type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)}
        hint="Shown in your local time. No expiration when left blank." />
      <fieldset className="tb-account-audience">
        <legend>Where to show this announcement</legend>
        <p>Always visible to signed-in members as a system-wide banner.</p>
        <label><input type="checkbox" checked={homepage} disabled={!publicSupported || busy} onChange={(event) => setHomepage(event.target.checked)} /> Also show on the public homepage</label>
        <p>{publicSupported ? 'Anyone visiting the website, including people without an account, can read this notice.' : capability.pending ? 'Checking homepage publishing support…' : 'Public homepage publishing requires an updated backend.'}</p>
      </fieldset>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tb-account-actions tb-account-actions--end">
        <Button type="button" tone="quiet" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy || !body.trim()}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Publish announcement'}</Button>
      </div>
    </form>
  </Dialog>;
}

export function AdminAnnouncements({ embedded = false }: { embedded?: boolean } = {}) {
  const list = useResource(AnnouncementApi.all);
  const [editing, setEditing] = useState<Announcement | null | undefined>(undefined);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inaccessible = list.error instanceof ApiError && (list.error.status === 401 || list.error.status === 403);
  async function toggle(entry: Announcement) {
    if (busy) return;
    setBusy(entry.id);
    setError(null);
    try { await AnnouncementApi.update(entry.id, { active: !entry.active }); notifyAnnouncementsChanged(); list.reload(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(null); }
  }
  return <div className={embedded ? 'tb-account-surface ta-announcements' : 'tb-page tb-account-surface'}>
    {embedded ? <div className="ta-section-actions">{list.value ? <Button onClick={() => setEditing(null)}>New announcement</Button> : null}</div>
      : <SurfaceHeader kicker="Instance admin" title="Announcements" lede="Publish system-wide banners and optionally display them publicly on the homepage."
        actions={list.value ? <Button onClick={() => setEditing(null)}>New announcement</Button> : undefined} />}
    {list.pending ? <Notice>Loading announcements…</Notice>
      : inaccessible ? <Notice tone="bad">Only platform administrators can manage announcements.</Notice>
      : list.error ? <LoadFailure error={list.error} onRetry={list.reload} />
      : !list.value?.length ? <Notice>No announcements yet.</Notice>
      : <ul className="tb-account-list" aria-label="Announcements">{list.value.map((entry) => {
        const expired = !!entry.expiresAt && new Date(entry.expiresAt).valueOf() <= Date.now();
        return <li className="tb-account-row" key={entry.id}>
          <div className="tb-account-row-copy">
            <div className="tb-account-identity"><span className={'tb-account-chip tb-account-chip--' + entry.level}>{LEVEL_LABELS[entry.level]}</span>
              <span className="tb-muted">{expired ? 'Expired' : entry.active ? 'Live' : 'Retired'}</span></div>
            <p className="tb-account-body">{entry.body}</p>
            <p className="tb-muted">{entry.showOnHomepage ? 'App + public homepage' : 'Signed-in app only'}</p>
            <p className="tb-muted">{entry.expiresAt ? 'Expires ' + (displayDate(entry.expiresAt) || 'at an unknown date') : 'No expiry'}</p>
          </div>
          <div className="tb-account-actions">
            <Button tone="quiet" disabled={busy !== null} onClick={() => setEditing(entry)}>Edit</Button>
            <Button tone="quiet" disabled={busy !== null || (!entry.active && expired)} onClick={() => void toggle(entry)}>
              {busy === entry.id ? 'Saving…' : entry.active ? 'Retire' : 'Reactivate'}</Button>
            <Button tone="danger" disabled={busy !== null} onClick={() => setRemoving(entry)}>Delete</Button>
          </div>
        </li>;
      })}</ul>}
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {editing !== undefined ? <AnnouncementEditor key={editing?.id ?? 'new'} entry={editing} onClose={() => setEditing(undefined)}
      onDone={() => { setEditing(undefined); list.reload(); }} /> : null}
    {removing ? <ConfirmRemoval title="Delete announcement?" description="This removes the notice permanently for the whole instance."
      remove={() => AnnouncementApi.remove(removing.id)} onClose={() => setRemoving(null)}
      onDone={() => { setRemoving(null); notifyAnnouncementsChanged(); list.reload(); }} /> : null}
  </div>;
}

export function notifyAnnouncementsChanged() { window.dispatchEvent(new Event(ANNOUNCEMENT_CHANGED)); }

/** Same timed floating notice system as the hosted and mobile clients. */
export function LiveAnnouncements() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return startAnnouncementBanner(ref.current, {
      identity: () => 'signed-in-instance',
      load: signal => AnnouncementApi.live(signal),
      resolveLink: href => APP_ONLY_PATH.test(href) ? routeHref(href) : href,
      onLink: (event, href) => {
        if (APP_ONLY_PATH.test(href) && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); navigate(href);
        }
      },
    });
  }, []);
  return createPortal(<section ref={ref} className="tc-system-banners" aria-label="Instance announcements" hidden />, document.body);
}
