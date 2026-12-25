import { useEffect, useRef, useState } from 'react';
import { request } from '../platform/api';
import { backendUrl } from '../platform/config';
import { pageSourceFormat } from '../platform/legacy';
import { adminRoute } from '../platform/platformAdminApi';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
import { DateLabel, LoadState, PageLink, readable, useRead } from './PageDirectory';

import { AdminPageBlocks } from './AdminPageBlocks';
import './admin-operations.css';
import './admin-publishing.css';

type Blocks = ReturnType<typeof pageSourceFormat.decode>['blocks'];
type Document = {
  route: string; title: string; status: string; legal: boolean;
  draft: Blocks; published: Blocks; draftAt?: string; publishedAt?: string; hasPendingDraft?: boolean;
};
type Revision = { id: string; revision: number; state: string; createdAt?: string; title?: string; isPublished?: boolean; isDraft?: boolean };
type Delta = { summary?: { added: number; removed: number; changed: number; unchanged: number }; titleChanged?: boolean;
  added?: Array<{block: Blocks[number]}>; removed?: Array<{block: Blocks[number]}>;
  changed?: Array<{before: Blocks[number]; after: Blocks[number]}> };
const livePages = new Set(['terms', 'privacy', 'instances-terms', 'trust-and-safety', 'support', 'security']);

const address = '/api/admin/pages';
const pathOf = (route: string) => address + '/' + encodeURIComponent(route);

export function AdminPublicPages({ route }: { route?: string }) {
  return route ? <OpenPage key={route} route={route} /> : <PageInventory />;
}

function pageState(page: Document) {
  if (page.status === 'PUBLISHED') {
    // The serialized editor source cannot identify a revision: a title-only
    // change, a restored revision, or normalized blocks can have identical text.
    const newerDraft = !!page.draftAt && (!page.publishedAt || Date.parse(page.draftAt) > Date.parse(page.publishedAt));
    const pending = page.hasPendingDraft ?? (newerDraft || JSON.stringify(page.draft) !== JSON.stringify(page.published));
    return page.draft.length && pending ? 'Draft update' : 'Published';
  }
  return page.draft.length ? 'Draft saved' : 'No saved draft';
}

function PageInventory() {
  const pages = useRead(signal => request<Document[]>('GET', address, { signal }), []);
  return <div className="tap-workflow">
    <header className="aow-toolbar">
      <div><p className="aow-kicker">Instance / Publishing</p><h2>Page inventory</h2>
        <p className="tap-help">Saving a draft does not change what visitors see.</p></div>
      <Button tone="quiet" onClick={pages.retry}>Refresh pages</Button>
    </header>
    <LoadState {...pages} empty={pages.data?.length === 0 ? 'No editable pages.' : undefined} />
    {pages.data?.length ? <div className="aow-sheet">{[false, true].map(legal => {
      const group = pages.data?.filter(page => page.legal === legal) || [];
      return group.length ? <section key={String(legal)}>
        <header className="aow-section"><h3>{legal ? 'Legal policies' : 'Site pages'}</h3><span>{group.length} listed</span></header>
        <ul className="tap-list">{group.map(page => <li key={page.route}>
          <Link to={adminRoute('pages', page.route)} className="tap-record">
            <span><strong>{page.title}</strong><small>/{page.route}{page.legal ? ' · Legal policy' : ''}</small></span>
            <span className="tap-chip" data-current={pageState(page) === 'Published'}>{pageState(page)}</span>
          </Link>
        </li>)}</ul>
      </section> : null;
    })}</div> : null}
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
  const [title, setTitle] = useState(initial.title);
  const [preview, setPreview] = useState<{ html?: string; error?: string } | null>(null);
  const [secondary, setSecondary] = useState<'unpublish' | number | null>(null);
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
  const openedBackend = useRef(backendUrl()).current;
  const parsed = pageSourceFormat.decode(source);
  const prompts = record.legal ? pageSourceFormat.operatorPrompts(parsed.blocks) : [];
  const dirty = source !== savedSource || title !== record.title;
  const valid = !!title.trim() && parsed.errors.length === 0 && parsed.blocks.length > 0;
  const pending = pageState(record) === 'Draft update';
  const publishBlocker = !valid ? 'Enter a title and valid page content before publishing.'
    : prompts.length ? 'Remove the remaining operator instructions before publishing.'
    : conflict ? 'Reload the saved revision before publishing.'
    : !dirty && !pending && record.status === 'PUBLISHED' ? 'There is no unpublished draft.'
    : '';
  const canPublish = !publishBlocker;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function resetEdits() {
    if (discard === 'reload') { reload(); return; }
    setSource(savedSource); setTitle(record.title); setDiscard(null); setFailure('');
    setStatus('Unsaved edits discarded. The saved version has not changed.');
  }

  function draftChanged(fresh: Document) {
    return fresh.title !== record.title || fresh.draftAt !== record.draftAt || JSON.stringify(fresh.draft) !== JSON.stringify(record.draft);
  }

  async function saveDraft(): Promise<Document> {
    const fresh = await request<Document>('GET', endpoint, { expectedBackend: openedBackend });
    if (draftChanged(fresh)) {
      setConflict(true);
      throw new Error('Someone changed this draft. Copy your edits before reloading the saved version.');
    }
    const next = await request<Document>('PUT', endpoint, { expectedBackend: openedBackend, body: { title: title.trim(), body: parsed.blocks } });
    const canonicalSource = pageSourceFormat.encode(next.draft);
    setRecord(next); setTitle(next.title);
    setSource(canonicalSource); setSavedSource(canonicalSource);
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
    if (busyRef.current || !canPublish || confirm.trim() !== record.route) return;
    busyRef.current = true;
    setBusy(true); setFailure(''); setStatus('');
    try {
      if (dirty || !record.draft.length) await saveDraft();
      else {
        const fresh = await request<Document>('GET', endpoint, { expectedBackend: openedBackend });
        if (draftChanged(fresh)) {
          setConflict(true);
          throw new Error('This draft changed before you published it. Reload and review the saved version.');
        }
      }
      const result = await request<Document>('POST', endpoint + '/publish', { expectedBackend: openedBackend, body: { confirm: confirm.trim() } });
      const canonicalSource = pageSourceFormat.encode(result.draft);
      setRecord(result); setTitle(result.title); setSource(canonicalSource); setSavedSource(canonicalSource); setConfirmation(false);
      setStatus('Published. The public page now uses this revision.');
    } catch (error) { setFailure(readable(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function previewDraft() {
    if (busyRef.current || !valid) return;
    busyRef.current = true; setBusy(true); setPreview({});
    try {
      const result = await request<{ html: string }>('PUT', endpoint, { expectedBackend: openedBackend, body: { preview: true, body: parsed.blocks } });
      if (typeof result.html !== 'string') throw new Error('The server did not return a preview.');
      setPreview({ html: result.html });
    } catch (error) { setPreview({ error: readable(error) }); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function applySecondary() {
    if (secondary === null || busyRef.current) return;
    busyRef.current = true; setBusy(true); setFailure('');
    try {
      const next = await request<Document>('POST', endpoint + (secondary === 'unpublish' ? '/unpublish' : '/revisions/' + secondary + '/restore'), { expectedBackend: openedBackend });
      setRecord(next);
      if (secondary === 'unpublish') setStatus('Unpublished. The site now serves its shipped template; the draft remains.');
      else {
        const restored = pageSourceFormat.encode(next.draft);
        setSource(restored); setSavedSource(restored); setTitle(next.title); setConflict(false);
        setStatus('Revision restored as a draft. The public page has not changed.');
      }
      setSecondary(null);
    } catch (error) { setFailure(readable(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <>
    <div className="aow-sheet">
      <header className="aow-toolbar tap-editor-tool">
        <div><p className="aow-kicker">{record.legal ? 'Legal policy' : 'Site page'} · <code>/{record.route}</code></p>
          <h2>{record.title}</h2></div>
        <span className="tap-chip" data-current={!dirty && pageState(record) === 'Published'}>{dirty ? 'Unsaved edits' : pageState(record)}</span>
          <div className="tap-actions">
            <Button type="button" disabled={busy || !valid || !dirty || conflict} onClick={() => void save()}>{busy && !confirmation ? 'Saving…' : 'Save draft'}</Button>
            <Button type="button" tone="quiet" disabled={busy || !valid} onClick={() => void previewDraft()}>Preview draft</Button>
            <Button type="button" tone="quiet" disabled={busy || !dirty} onClick={() => setDiscard('local')}>Discard edits</Button>
          </div>
      </header>
      <div className="tap-grid">
      <section className="aow-content" aria-label="Draft editor">
        <div className="tap-workflow">
          {!record.draft.length && !record.published.length ? <Notice>This page is still serving its shipped template. Paste the complete reviewed replacement to start a saved draft.</Notice> : null}
          {record.legal ? <Notice>Before publishing, provide the real operator identity, jurisdiction, contact details and effective date. Have a qualified lawyer review the policy for your instance.</Notice> : null}
          <label className="ui-field">Page title<input className="ui-input" value={title} maxLength={160} disabled={busy}
            onChange={event => { setTitle(event.currentTarget.value); setStatus(''); }} /></label>
          <label className="ui-field">Page source
            <textarea className="ui-input tap-source" value={source} onChange={event => { setSource(event.target.value); setStatus(''); }} rows={18}
              disabled={busy} spellCheck={false} aria-describedby="ta-page-source-help" />
          </label>
          <p className="tap-help" id="ta-page-source-help">Use headings, paragraphs, lists and links, or add Custom HTML via Edit blocks. Code blocks still display source.</p>
          <AdminPageBlocks source={source} route={record.route} disabled={busy} update={value => { setSource(value); setStatus(''); }} />
          {source.trim() && parsed.errors.length ? <Notice tone="bad">{parsed.errors.map(error => typeof error === 'string' ? error : error.message || 'Check the source format.').join(' ')}</Notice> : null}
          {prompts.length ? <Notice>Replace the OPERATOR instructions or remove the template review note in blocks {prompts.join(', ')} before publishing. You can still save a draft.</Notice> : null}
          {status ? <Notice tone="good">{status}</Notice> : null}
          {failure && !confirmation && secondary === null ? <Notice tone="bad">{failure}</Notice> : null}
          {conflict ? <Button tone="quiet" disabled={busy} onClick={() => dirty ? setDiscard('reload') : reload()}>Reload saved version</Button> : null}

        </div>
      </section>
      <aside className="tap-workflow tap-aside" aria-label="Publishing controls">
        <div className="aow-content"><h3>Publication</h3>
          <div className="tap-workflow">
            <dl className="tap-facts">
              <div><dt>Saved draft</dt><dd>{record.draftAt ? <DateLabel value={record.draftAt} /> : 'Not saved'}</dd></div>
              <div><dt>Last published</dt><dd>{record.publishedAt ? <DateLabel value={record.publishedAt} /> : 'No published revision'}</dd></div>
            </dl>
            <p className="tap-help">{pending ? 'The saved draft has changes visitors cannot see yet.' : dirty ? 'Publishing will save these edits and make them public.' : 'The public page only changes after you confirm publication.'}</p>
            <Button type="button" tone="quiet" disabled={busy || !canPublish} aria-describedby={publishBlocker ? 'publish-blocker' : undefined} onClick={() => {
              setConfirm(''); setFailure(''); setConfirmation(true);
            }}>{record.status === 'PUBLISHED' ? 'Publish update' : 'Publish page'}</Button>
            {publishBlocker ? <p className="tap-help" id="publish-blocker" role="status">{publishBlocker}</p> : null}
            {livePages.has(record.route) ? <a href={'/' + record.route} target="_blank" rel="noopener noreferrer">Open live page</a> : null}
            {record.status === 'PUBLISHED' ? <Button type="button" tone="danger" disabled={busy}
              onClick={() => { setFailure(''); setSecondary('unpublish'); }}>Unpublish</Button> : null}
            <Button type="button" tone="quiet" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}>{historyOpen ? 'Hide revision history' : 'Revision history'}</Button>
          </div>
        </div>
        {historyOpen ? <History key={record.draftAt + '/' + record.publishedAt} endpoint={endpoint} onRestore={revision => { setFailure(''); setSecondary(revision); }} /> : null}
      </aside>
      </div>
    </div>
    {preview ? <Dialog open title="Draft preview" description="This is the server-rendered draft. The live page has not changed. External images are not loaded in this preview."
      onClose={() => { if (!busy) setPreview(null); }} actions={<Button tone="quiet" disabled={busy} onClick={() => setPreview(null)}>Close preview</Button>}>
      {preview.error ? <Notice tone="bad">{preview.error}</Notice> : preview.html !== undefined ?
        <iframe className="tap-preview" title="Rendered page source" sandbox="" referrerPolicy="no-referrer"
          srcDoc={'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; frame-src &#39;self&#39; about:"><style>body{font:1rem/1.6 system-ui;margin:1rem;overflow-wrap:anywhere}pre{white-space:pre-wrap}img{max-width:100%}td,th{border:1px solid;padding:.3rem}</style><main>' + preview.html + '</main>'} />
        : <p role="status">Rendering draft…</p>}
    </Dialog> : null}
    {secondary !== null ? <Dialog open title={secondary === 'unpublish' ? 'Unpublish /' + record.route + '?' : 'Restore revision ' + secondary + '?'}
      description={secondary === 'unpublish' ? 'Visitors will see the shipped template. The saved draft and revision history are retained.' :
        'This replaces the current draft' + (dirty ? ' and discards your unsaved edits' : '') + '. It does not publish the restored revision.'}
      onClose={() => { if (!busy) setSecondary(null); }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => setSecondary(null)}>Cancel</Button>
        <Button tone={secondary === 'unpublish' ? 'danger' : 'primary'} disabled={busy}
          onClick={() => void applySecondary()}>{busy ? 'Working…' : secondary === 'unpublish' ? 'Confirm unpublish' : 'Restore draft'}</Button>
      </>}>
      {failure ? <Notice tone="bad">{failure}</Notice> : null}
    </Dialog> : null}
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
        <Button type="button" disabled={busy || !canPublish || confirm.trim() !== record.route} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Confirm publish'}</Button>
      </>}>
      <label className="ui-field">Type {record.route} to confirm<input className="ui-input" value={confirm}
        onChange={event => setConfirm(event.target.value)} disabled={busy} /></label>
      {failure ? <Notice tone="bad">{failure}</Notice> : null}
    </Dialog> : null}
  </>;
}

function History({ endpoint, onRestore }: { endpoint: string; onRestore: (revision: number) => void }) {
  const versions = useRead(signal => request<Revision[]>('GET', endpoint + '/revisions', { signal }), [endpoint]);
  const [compare, setCompare] = useState(false);
  return <section className="aow-content tap-history" aria-label="Revision history">
    <LoadState {...versions} empty={versions.data?.length === 0 ? 'No revisions.' : undefined} />
    {versions.data && versions.data.length > 1 ? <Button tone="quiet" onClick={() => setCompare(true)}>Compare revisions</Button> : null}
    {versions.data?.length ? <ul className="tap-list">{versions.data.map(row => <li className="tap-revision" key={row.id}>
      <strong>Revision {row.revision}</strong><small>{row.state.toLowerCase()} <DateLabel value={row.createdAt} /> {row.title}{row.isDraft ? ' · Current draft' : ''}{row.isPublished ? ' · Published revision' : ''}</small>
      <Button tone="quiet" aria-label={'Restore revision ' + row.revision} onClick={() => onRestore(row.revision)}>Restore</Button>
    </li>)}</ul> : null}
    {compare && versions.data?.length ? <Compare endpoint={endpoint} revisions={versions.data} close={() => setCompare(false)} /> : null}
  </section>;
}

function Compare({ endpoint, revisions, close }: { endpoint: string; revisions: Revision[]; close: () => void }) {
  const [from, setFrom] = useState(String(revisions[1]?.revision || ''));
  const [to, setTo] = useState(String(revisions[0]?.revision || ''));
  const [pair, setPair] = useState('');
  return <Dialog open title="Compare revisions" onClose={close}>
    <div className="tap-workflow">
      <div className="tap-form-columns">
        <label className="ui-field">From revision<select className="ui-input" value={from} onChange={event => setFrom(event.currentTarget.value)}>
          {revisions.map(row => <option key={row.id} value={row.revision}>{row.revision} · {row.state.toLowerCase()}</option>)}
        </select></label>
        <label className="ui-field">To revision<select className="ui-input" value={to} onChange={event => setTo(event.currentTarget.value)}>
          {revisions.map(row => <option key={row.id} value={row.revision}>{row.revision} · {row.state.toLowerCase()}</option>)}
        </select></label>
      </div>
      <Button disabled={!from || !to || from === to} onClick={() => setPair(new URLSearchParams({ from, to }).toString())}>Compare</Button>
      {pair ? <Comparison key={pair} address={endpoint + '/revisions/compare?' + pair} /> : null}
    </div>
  </Dialog>;
}

function Comparison({ address }: { address: string }) {
  const delta = useRead(signal => request<Delta>('GET', address, { signal }), [address]);
  const result = delta.data;
  const summary = result?.summary;
  return <><LoadState {...delta} />
    {summary ? <p>{summary.added} added · {summary.removed} removed · {summary.changed} changed · {summary.unchanged} unchanged{result?.titleChanged ? ' · Title changed' : ''}</p> : null}
    {result ? <ul className="tap-list tap-diff">
      {(result.added || []).map((entry, i) => <li key={'a'+i}><strong>Added</strong><pre>{pageSourceFormat.encode([entry.block])}</pre></li>)}
      {(result.removed || []).map((entry, i) => <li key={'r'+i}><strong>Removed</strong><pre>{pageSourceFormat.encode([entry.block])}</pre></li>)}
      {(result.changed || []).map((entry, i) => <li key={'c'+i}><strong>Changed</strong><pre>{'Before: ' + pageSourceFormat.encode([entry.before]) + '\nAfter: ' + pageSourceFormat.encode([entry.after])}</pre></li>)}
    </ul> : null}
  </>;
}
