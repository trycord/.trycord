import { useState } from 'react';
import { request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { CommunityLinks } from './CommunityPages';
import { LoadState, Page, readable, useRead } from './PageDirectory';

export function CommunityBlockedTerms({ serverId }: { serverId: string }) {
  const path = '/api/servers/' + encodeURIComponent(serverId) + '/blocked-terms';
  const state = useRead(signal => request<{ terms: string[] }>('GET', path, { signal }), [serverId]);
  const [term, setTerm] = useState('');
  const [remove, setRemove] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<string[] | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const terms = current ?? state.data?.terms ?? [];
  async function change(removed: string) {
    if (busy) return;
    if (!removed && !term.trim()) return;
    setError(''); setStatus(''); setBusy(true);
    try {
      const updated = removed
        ? await request<{ terms: string[] }>('DELETE', path + '/' + encodeURIComponent(removed))
        : await request<{ terms: string[] }>('POST', path, { body: { term: term.trim() } });
      setCurrent(updated.terms);
      if (removed) setRemove('');
      else setTerm('');
      setStatus(removed ? 'Term unblocked.' : 'Term blocked.');
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  return <Page group="Community settings" title="Blocked terms" summary="Manage the terms the server rejects in plaintext messages. The filter cannot read encrypted content.">
    <CommunityLinks serverId={serverId} showManage={!!state.data} selected="/settings" />
    <LoadState {...state} />
    {state.data ? <Card title="Message filter">
      <form className="tb-stack" onSubmit={event => { event.preventDefault(); void change(''); }}>
        <label className="ui-field">Term to block<input className="ui-input" value={term} maxLength={128}
          onChange={event => setTerm(event.currentTarget.value)} /></label>
        <Button type="submit" disabled={busy || !term.trim()}>Block term</Button>
        {status ? <p role="status">{status}</p> : null}
        {error && !remove ? <Notice tone="bad">{error}</Notice> : null}
        {terms.length ? <ul className="tb-list">
          {terms.map(value => <li className="tb-list-row" key={value}><code className="tb-list-main">{value}</code>
            <Button tone="quiet" disabled={busy} aria-label={'Unblock ' + value} onClick={() => { setError(''); setRemove(value); }}>Unblock</Button>
          </li>)}
        </ul> : <p className="tb-muted">No terms are blocked.</p>}
      </form>
    </Card> : null}
    {remove ? <Dialog open title={'Unblock “' + remove + '”?'} description="The server will stop filtering this term."
      onClose={() => { if (!busy) { setRemove(''); setError(''); } }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => { setRemove(''); setError(''); }}>Cancel</Button>
        <Button disabled={busy} onClick={() => void change(remove)}>Confirm unblock</Button>
      </>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </Page>;
}
