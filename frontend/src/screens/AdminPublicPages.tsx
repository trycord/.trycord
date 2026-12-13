import { useEffect, useRef, useState } from 'react';
import { request } from '../platform/api';
import { pageSourceFormat } from '../platform/legacy';
import { adminRoute } from '../platform/platformAdminApi';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, PageLink, readable, useRead } from './PageDirectory';

import './admin-publishing.css';

type Blocks = ReturnType<typeof pageSourceFormat.decode>['blocks'];
type Document = {
  route: string; title: string; status: string; legal: boolean;
  draft: Blocks; published: Blocks; draftAt?: string; publishedAt?: string;
};
type Revision = { id: string; revision: number; state: string; createdAt?: string };

const address = '/api/admin/pages';
const pathOf = (route: string) => address + '/' + encodeURIComponent(route);

export function AdminPublicPages({ route }: { route?: string }) {
  return route ? <OpenPage key={route} route={route} /> : <PageInventory />;
}

function pageState(page: Document) {
  if (page.status === 'PUBLISHED') {
    return page.draft.length && pageSourceFormat.encode(page.draft) !== pageSourceFormat.encode(page.published) ? 'Draft update' : 'Published';
  }
  return page.draft.length ? 'Draft saved' : 'No saved draft';
}

function PageInventory() {
  const pages = useRead(signal => request<Document[]>('GET', address, { signal }), []);
  return <div className="tap-workflow">
    <Card title="Page inventory">
      <p className="tap-help">Edit and review a complete replacement before publishing it. Saving a draft does not change what visitors see.</p>
      <LoadState {...pages} empty={pages.data?.length === 0 ? 'No editable pages.' : undefined} />
      {pages.data?.length ? <ul className="tap-list">{pages.data.map(page => <li key={page.route}>
        <Link to={adminRoute('pages', page.route)} className="tap-record">
          <span><strong>{page.title}</strong><small>/{page.route}{page.legal ? ' · Legal policy' : ''}</small></span>
          <span className="tap-chip" data-current={pageState(page) === 'Published'}>{pageState(page)}</span>
        </Link>
      </li>)}</ul> : null}
    </Card>
  </div>;
}

function OpenPage({ route }: { route: string }) {
  const result = useRead(signal => request<Document>('GET', pathOf(route), { signal }), [route]);
  return <div className="tap-workflow">
    <div><PageLink to={adminRoute('pages')}>All public pages</PageLink></div>
    <LoadState {...result} />
    {result.data ? <Editor initial={result.data} reload={result.retry} /> : null}
  </div>;
}

function Editor({ initial, reload }: { initial: Document; reload: () => void }) {
  const [record, setRecord] = useState(initial);
  const [source, setSource] = useState(() => pageSourceFormat.encode(initial.draft.length ? initial.draft : initial.published));
  const [savedSource, setSavedSource] = useState(source);
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [discard, setDiscard] = useState<'local' | 'reload' | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [conflict, setConflict] = useState(false);
  const endpoint = pathOf(record.route);
  const parsed = pageSourceFormat.decode(source);
  const prompts = record.legal ? pageSourceFormat.operatorPrompts(parsed.blocks) : [];
  const dirty = source !== savedSource;
  const valid = parsed.errors.length === 0 && parsed.blocks.length > 0;
  const pending = pageState(record) === 'Draft update';
  const canPublish = valid && !prompts.length && !conflict && (dirty || pending || record.status !== 'PUBLISHED');
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function resetEdits() {
    if (discard === 'reload') { reload(); return; }
    setSource(savedSource); setDiscard(null); setFailure('');
    setStatus('Unsaved edits discarded. The saved version has not changed.');
  }

  function draftChanged(fresh: Document) {
    return fresh.draftAt !== record.draftAt || pageSourceFormat.encode(fresh.draft) !== pageSourceFormat.encode(record.draft);
  }

  async function saveDraft(): Promise<Document> {
    const fresh = await request<Document>('GET', endpoint);
    if (draftChanged(fresh)) {
      setConflict(true);
      throw new Error('Someone changed this draft. Copy your edits before reloading the saved version.');
    }
    const next = await request<Document>('PUT', endpoint, { body: { title: record.title, body: parsed.blocks } });
    setRecord(next);
    setSavedSource(source);
    return next;
  }

  async function save() {
    if (busyRef.current || !valid || !dirty || conflict) return;
    busyRef.current = true;
    setBusy(true); setFailure(''); setStatus('');
    try {
      await saveDraft();
      setStatus('Draft saved on this instance. The public page has not changed.');
    } catch (error) { setFailure(readable(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function publish() {
    if (busyRef.current || !canPublish || confirm !== record.route) return;
    busyRef.current = true;
    setBusy(true); setFailure(''); setStatus('');
    try {
      if (dirty || !record.draft.length) await saveDraft();
      else {
        const fresh = await request<Document>('GET', endpoint);
        if (draftChanged(fresh)) {
          setConflict(true);
          throw new Error('This draft changed before you published it. Reload and review the saved version.');
        }
      }
      const result = await request<Document>('POST', endpoint + '/publish', { body: { confirm } });
      setRecord(result); setSavedSource(source); setConfirmation(false);
      setStatus('Published. The public page now uses this revision.');
    } catch (error) { setFailure(readable(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  return <>
    <div className="tap-grid">
      <Card title={record.title}>
        <div className="tap-workflow">
          <div className="tap-bar"><code>/{record.route}</code>
            <span className="tap-chip" data-current={!dirty && pageState(record) === 'Published'}>{dirty ? 'Unsaved edits' : pageState(record)}</span>
          </div>
          {!record.draft.length && !record.published.length ? <Notice>This page is still serving its shipped template. Paste the complete reviewed replacement to start a saved draft.</Notice> : null}
          <label className="ui-field">Page source
            <textarea className="ui-input tap-source" value={source} onChange={event => { setSource(event.target.value); setStatus(''); }} rows={18}
              disabled={busy} spellCheck={false} aria-describedby="ta-page-source-help" />
          </label>
          <p className="tap-help" id="ta-page-source-help">Use headings, paragraphs, lists and links. Review the full page before publishing.</p>
          {source.trim() && parsed.errors.length ? <Notice tone="bad">{parsed.errors.map(error => typeof error === 'string' ? error : error.message || 'Check the source format.').join(' ')}</Notice> : null}
          {prompts.length ? <Notice>Replace the OPERATOR instructions or remove the template review note in blocks {prompts.join(', ')} before publishing. You can still save a draft.</Notice> : null}
          {status ? <Notice tone="good">{status}</Notice> : null}
          {failure && !confirmation ? <Notice tone="bad">{failure}</Notice> : null}
          {conflict ? <Button tone="quiet" disabled={busy} onClick={() => dirty ? setDiscard('reload') : reload()}>Reload saved version</Button> : null}
          <div className="tap-actions">
            <Button type="button" disabled={busy || !valid || !dirty || conflict} onClick={() => void save()}>{busy && !confirmation ? 'Saving…' : 'Save draft'}</Button>
            <Button type="button" tone="quiet" disabled={busy || !dirty} onClick={() => setDiscard('local')}>Discard edits</Button>
          </div>
        </div>
      </Card>
      <aside className="tap-workflow" aria-label="Publishing controls">
        <Card title="Publication">
          <div className="tap-workflow">
            <dl className="tap-facts">
              <div><dt>Saved draft</dt><dd>{record.draftAt ? <DateLabel value={record.draftAt} /> : 'Not saved'}</dd></div>
              <div><dt>Last published</dt><dd>{record.publishedAt ? <DateLabel value={record.publishedAt} /> : 'No published revision'}</dd></div>
            </dl>
            <p className="tap-help">{pending ? 'The saved draft has changes visitors cannot see yet.' : dirty ? 'Publishing will save these edits and make them public.' : 'The public page only changes after you confirm publication.'}</p>
            <Button type="button" tone="quiet" disabled={busy || !canPublish} onClick={() => {
              setConfirm(''); setFailure(''); setConfirmation(true);
            }}>{record.status === 'PUBLISHED' ? 'Publish update' : 'Publish page'}</Button>
            <Button type="button" tone="quiet" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>{historyOpen ? 'Hide revision history' : 'Revision history'}</Button>
          </div>
        </Card>
        {historyOpen ? <History key={record.draftAt + '/' + record.publishedAt} endpoint={endpoint} /> : null}
      </aside>
    </div>
    {discard ? <Dialog open title={discard === 'reload' ? 'Reload and discard edits?' : 'Discard unsaved edits?'}
      description="Only your unsaved edits will be lost. The saved draft and public version will not change."
      onClose={() => setDiscard(null)} actions={<>
        <Button type="button" tone="quiet" onClick={() => setDiscard(null)}>Keep editing</Button>
        <Button type="button" onClick={resetEdits}>Discard edits</Button>
      </>} /> : null}
    {confirmation ? <Dialog open title={'Publish /' + record.route + '?'}
      description="Everyone who visits this page will see this revision. The prior version stays in history."
      onClose={() => { if (!busy) { setConfirmation(false); setFailure(''); } }} actions={<>
        <Button type="button" tone="quiet" disabled={busy} onClick={() => setConfirmation(false)}>Cancel</Button>
        <Button type="button" disabled={busy || confirm !== record.route} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Confirm publish'}</Button>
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
    {versions.data?.length ? <ul className="tap-list">{versions.data.map(row => <li className="tap-revision" key={row.id}>
      <strong>Revision {row.revision}</strong><small>{row.state.toLowerCase()} <DateLabel value={row.createdAt} /></small>
    </li>)}</ul> : null}
  </Card>;
}
