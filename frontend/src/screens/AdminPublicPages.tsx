import { useState } from 'react';
import { request } from '../platform/api';
import { pageSourceFormat } from '../platform/legacy';
import { adminRoute } from '../platform/platformAdminApi';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, readable, useRead } from './PageDirectory';

type Blocks = ReturnType<typeof pageSourceFormat.decode>['blocks'];
type Document = {
  route: string; title: string; status: string; legal: boolean;
  draft: Blocks; published: Blocks; draftAt?: string; publishedAt?: string;
};
type Revision = { id: string; revision: number; state: string; createdAt?: string };

const address = '/api/admin/pages';
const pathOf = (route: string) => address + '/' + encodeURIComponent(route);

export function AdminPublicPages({ route }: { route?: string }) {
  const pages = useRead(signal => request<Document[]>('GET', address, { signal }), []);
  if (route) return <OpenPage key={route} route={route} />;
  return <Card title="Public pages">
    <LoadState {...pages} empty={pages.data?.length === 0 ? 'No editable pages.' : undefined} />
    {pages.data?.length ? <ul className="tb-list tb-setting-tiles">{pages.data.map(page => <li key={page.route}>
      <Link to={adminRoute('pages', page.route)} className="tb-setting-tile">
        <span className="tb-setting-tile-copy"><strong>{page.title}</strong>
          <span className="tb-setting-tile-description">/{page.route} · {page.status.toLowerCase()}</span></span>
      </Link>
    </li>)}</ul> : null}
  </Card>;
}

function OpenPage({ route }: { route: string }) {
  const result = useRead(signal => request<Document>('GET', pathOf(route), { signal }), [route]);
  return <>
    <p><Link to={adminRoute('pages')}>All public pages</Link></p>
    <LoadState {...result} />
    {result.data ? <Editor initial={result.data} reload={result.retry} /> : null}
  </>;
}

function Editor({ initial, reload }: { initial: Document; reload: () => void }) {
  const [record, setRecord] = useState(initial);
  const [source, setSource] = useState(() => pageSourceFormat.encode(initial.draft.length ? initial.draft : initial.published));
  const [savedSource, setSavedSource] = useState(source);
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conflict, setConflict] = useState(false);
  const endpoint = pathOf(record.route);
  const parsed = pageSourceFormat.decode(source);
  const prompts = record.legal ? pageSourceFormat.operatorPrompts(parsed.blocks) : [];
  const dirty = source !== savedSource;
  const valid = parsed.errors.length === 0 && parsed.blocks.length > 0;
  const pending = record.status === 'PUBLISHED' && record.draftAt && record.publishedAt
    && record.draftAt > record.publishedAt;

  async function saveDraft(): Promise<Document | null> {
    const fresh = await request<Document>('GET', endpoint);
    if ((fresh.draftAt || '') !== (record.draftAt || '')) {
      setConflict(true);
      throw new Error('Someone changed this draft. Copy your edits before reloading the saved version.');
    }
    const next = await request<Document>('PUT', endpoint, { body: { title: record.title, body: parsed.blocks } });
    setRecord(next);
    setSavedSource(source);
    return next;
  }

  async function save() {
    if (busy || !valid) return;
    setBusy(true); setFailure(''); setStatus('');
    try {
      await saveDraft();
      setStatus('Draft saved on this instance. The public page has not changed.');
    } catch (error) { setFailure(readable(error)); }
    finally { setBusy(false); }
  }

  async function publish() {
    if (busy || !valid || prompts.length || confirm !== record.route) return;
    setBusy(true); setFailure(''); setStatus('');
    try {
      if (dirty || !record.draft.length) await saveDraft();
      else {
        const fresh = await request<Document>('GET', endpoint);
        if ((fresh.draftAt || '') !== (record.draftAt || '')) {
          setConflict(true);
          throw new Error('This draft changed before you published it. Reload and review the saved version.');
        }
      }
      const result = await request<Document>('POST', endpoint + '/publish', { body: { confirm } });
      setRecord(result); setSavedSource(source); setConfirmation(false);
      setStatus('Published. The public page now uses this revision.');
    } catch (error) { setFailure(readable(error)); }
    finally { setBusy(false); }
  }

  return <>
    <Card title={record.title}>
      <div className="tb-stack">
        <p>/{record.route} · {record.status.toLowerCase()} {record.publishedAt ? <>· Published <DateLabel value={record.publishedAt} /></> : null}</p>
        {pending ? <Notice>The saved draft has changes visitors cannot see yet. Publish the update when it is ready.</Notice> : null}
        {!initial.draft.length && !initial.published.length ? <Notice>This page is still serving its shipped template. Paste the complete reviewed replacement here to start a saved draft.</Notice> : null}
        <label className="ui-field">Page source
          <textarea className="ui-input" value={source} onChange={event => setSource(event.target.value)} rows={18}
            disabled={busy} spellCheck={false} aria-describedby="ta-page-source-help" />
        </label>
        <p className="tb-muted" id="ta-page-source-help">Use headings, paragraphs, lists and links. Review the full policy before publishing.</p>
        {parsed.errors.length ? <Notice tone="bad">{parsed.errors.map(error => typeof error === 'string' ? error : error.message || 'Check the source format.').join(' ')}</Notice> : null}
        {prompts.length ? <Notice>Replace the OPERATOR instructions or remove the template review note in blocks {prompts.join(', ')} before publishing. You can still save a draft.</Notice> : null}
        {status ? <p role="status">{status}</p> : null}
        {failure && !confirmation ? <Notice tone="bad">{failure}</Notice> : null}
        {conflict ? <Button tone="quiet" disabled={busy} onClick={reload}>Reload saved version</Button> : null}
        <div className="tp-actions">
          <Button type="button" disabled={busy || !valid || !dirty} onClick={() => void save()}>Save draft</Button>
          <Button type="button" tone="quiet" disabled={busy || !valid || !!prompts.length} onClick={() => {
            setConfirm(''); setFailure(''); setConfirmation(true);
          }}>{record.status === 'PUBLISHED' ? 'Publish update' : 'Publish page'}</Button>
          <Button type="button" tone="quiet" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>Revision history</Button>
        </div>
      </div>
    </Card>
    {historyOpen ? <History key={record.draftAt + '/' + record.publishedAt} endpoint={endpoint} /> : null}
    {confirmation ? <Dialog open title={'Publish /' + record.route + '?'}
      description="Everyone who visits this page will see this revision. The prior version stays in history."
      onClose={() => { if (!busy) { setConfirmation(false); setFailure(''); } }} actions={<>
        <Button type="button" tone="quiet" disabled={busy} onClick={() => setConfirmation(false)}>Cancel</Button>
        <Button type="button" disabled={busy || confirm !== record.route} onClick={() => void publish()}>Confirm publish</Button>
      </>}>
      <label className="ui-field">Type {record.route} to confirm<input className="ui-input" value={confirm}
        onChange={event => setConfirm(event.target.value)} disabled={busy} /></label>
      {failure ? <Notice tone="bad">{failure}</Notice> : null}
    </Dialog> : null}
  </>;
}

function History({ endpoint }: { endpoint: string }) {
  const versions = useRead(signal => request<Revision[]>('GET', endpoint + '/revisions', { signal }), [endpoint]);
  return <Card title="Revision history">
    <LoadState {...versions} empty={versions.data?.length === 0 ? 'No revisions.' : undefined} />
    {versions.data?.length ? <ul className="tb-list">{versions.data.map(row => <li className="tb-list-row" key={row.id}>
      Revision {row.revision} · {row.state.toLowerCase()} <DateLabel value={row.createdAt} />
    </li>)}</ul> : null}
  </Card>;
}
