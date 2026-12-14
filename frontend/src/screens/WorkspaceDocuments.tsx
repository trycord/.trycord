import { useState, type FormEvent } from 'react';
import { navigate } from '../platform/router';
import { WorkspaceApi, safeWorkspaceLink, visibleInWorkspace, workspaceRoute, type Doc, type DocBlock, type DocRevision } from '../platform/workspaceApi';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, useRead } from './PageDirectory';
import { WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess, useWorkspaceAction } from './WorkspaceLayout';

export function DocumentContent({ blocks }: { blocks: DocBlock[] }) {
  return <div className="tw-doc">
    {blocks.map((block, index) => {
      switch (block.type) {
        case 'heading': return block.level === 1 ? <h2 key={index}>{block.text}</h2>
          : block.level === 3 ? <h4 key={index}>{block.text}</h4> : <h3 key={index}>{block.text}</h3>;
        case 'lead': return <p className="tb-lede" key={index}>{block.text}</p>;
        case 'list': {
          const Tag = block.ordered ? 'ol' : 'ul';
          return <Tag key={index}>{block.items?.map((row, i) => <li key={i}>{row}</li>)}</Tag>;
        }
        case 'note': return <aside key={index} className={'tw-note' + (block.kind === 'warn' ? ' tw-note--warning' : '')}>{block.text}</aside>;
        case 'rule': return <hr key={index} />;
        case 'link':
        case 'image': {
          const href = safeWorkspaceLink(block.type === 'image' ? block.src : block.href);
          const label = block.type === 'image' ? 'Open image: ' + (block.alt || 'Image') : block.text || href;
          return href ? <p key={index}><a href={href} target="_blank" rel="noopener noreferrer">{label}</a></p>
            : <p key={index}>{label || 'Link unavailable'}</p>;
        }
        case 'quote': return <blockquote key={index}>{block.text}{block.attribution ? <cite>{block.attribution}</cite> : null}</blockquote>;
        case 'code': return <pre key={index}><code>{block.text}</code></pre>;
        case 'table': return <div className="tw-table-wrap" key={index} tabIndex={0} role="region" aria-label={block.caption || 'Document table'}>
          <table>{block.caption ? <caption>{block.caption}</caption> : null}
            <thead><tr>{block.headers?.map((name, i) => <th scope="col" key={i}>{name}</th>)}</tr></thead>
            <tbody>{block.rows?.map((row, r) => <tr key={r}>{row.map((value, i) => <td key={i}>{value}</td>)}</tr>)}</tbody>
          </table>
        </div>;
        default: return block.text ? <p key={index}>{block.text}</p> : null;
      }
    })}
  </div>;
}

const newTypes = [
  ['paragraph', 'Paragraph'], ['heading', 'Heading'], ['quote', 'Quotation'], ['list', 'List'],
  ['note', 'Note'], ['link', 'Link'], ['code', 'Code'], ['rule', 'Divider'],
] as const;
function editable(block: DocBlock): boolean {
  return ['paragraph', 'heading', 'lead', 'quote', 'list', 'note', 'link', 'code', 'rule'].includes(block.type);
}
function cleaned(blocks: DocBlock[]) {
  // Retain every existing block and all fields unless the author explicitly
  // removes it. Editable text-bearing blocks must still satisfy server schema.
  for (const block of blocks) {
    if (!editable(block) || block.type === 'rule') continue;
    if (block.type === 'list') {
      if (!block.items?.some((item) => item.trim())) throw new Error('A list needs at least one item.');
    } else if (block.type === 'link') {
      if (!safeWorkspaceLink(block.href?.trim())) throw new Error('Enter a valid address for each link.');
    } else if (!block.text?.trim()) throw new Error('Fill in each text block or remove the empty block.');
  }
  return blocks.map((block) => block.type === 'list' ? { ...block, items: block.items?.map((item) => item.trim()).filter(Boolean) }
    : block.type === 'link' ? { ...block, href: block.href?.trim() } : block);
}
function DocumentEditor({ initial, save, cancel }: {
  initial?: Doc; save: (title: string, blocks: DocBlock[]) => Promise<void>; cancel: () => void;
}) {
  const action = useWorkspaceAction();
  const [title, setTitle] = useState(initial?.title || '');
  const [blocks, setBlocks] = useState<DocBlock[]>(() => initial?.body || [{ type: 'paragraph', text: '' }]);
  const [type, setType] = useState('paragraph');
  function change(index: number, patch: Partial<DocBlock>) {
    setBlocks((previous) => previous.map((block, i) => i === index ? { ...block, ...patch } : block));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => { await save(title.trim(), cleaned(blocks)); });
  }
  return <form className="tp-stack" onSubmit={submit}>
    {initial ? <p className="tp-meta">Editing revision {initial.revision}. Concurrent changes are never overwritten.</p> : null}
    <label className="tp-field">Document title<input className="ui-input" value={title} maxLength={128}
      onChange={(event) => setTitle(event.currentTarget.value)} required /></label>
    {blocks.map((block, i) => <fieldset className="tw-block" key={i}>
      <legend>{newTypes.find(([value]) => value === block.type)?.[1] || block.type} {i + 1}</legend>
      {!editable(block) ? <><DocumentContent blocks={[block]} /><p className="tp-meta">This block stays intact when you save.</p></> : null}
      {editable(block) && !['list', 'rule'].includes(block.type) ? <label className="tp-field">{block.type === 'link' ? 'Label' : 'Text'}
        <textarea className="ui-input" rows={block.type === 'heading' ? 1 : 3} value={block.text || ''}
          onChange={(event) => change(i, { text: event.currentTarget.value })} /></label> : null}
      {block.type === 'link' ? <label className="tp-field">Address<input className="ui-input" value={block.href || ''}
        onChange={(event) => change(i, { href: event.currentTarget.value })} /></label> : null}
      {block.type === 'list' ? <>
        <label className="tp-field">One item per line<textarea className="ui-input" value={block.items?.join('\n') || ''}
          onChange={(event) => change(i, { items: event.currentTarget.value.split('\n') })} rows={3} /></label>
        <label><input type="checkbox" role="switch" className="ui-switch-input" checked={!!block.ordered} onChange={(event) => change(i, { ordered: event.currentTarget.checked })} /> Numbered list</label>
      </> : null}
      <div><Button tone="quiet" type="button" onClick={() => setBlocks((previous) => previous.filter((_, n) => n !== i))}
        aria-label={'Remove block ' + (i + 1)}>Remove block</Button></div>
    </fieldset>)}
    <div className="tp-form-row">
      <label className="tp-field tp-field--short">Block type<select className="ui-input" value={type} onChange={(event) => setType(event.currentTarget.value)}>
        {newTypes.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
      </select></label>
      <Button tone="quiet" onClick={() => setBlocks((previous) => previous.concat({
        type, ...(type === 'heading' ? { level: 2 } : {}), ...(type === 'list' ? { items: [''] } : {}),
      }))}>Add block</Button>
    </div>
    {action.feedback}
    <div className="tp-actions">
      <Button tone="quiet" disabled={action.busy} onClick={cancel}>Discard draft</Button>
      <Button type="submit" disabled={action.busy || !title.trim()}>{action.busy ? 'Saving…' : initial ? 'Save revision' : 'Create document'}</Button>
    </div>
  </form>;
}

export function WorkspaceDocuments({ server, item, viewerId }: { server: string; item?: string; viewerId: string }) {
  return item ? <DocumentDetail key={item} server={server} item={item} viewerId={viewerId} /> : <DocumentsList server={server} />;
}
function DocumentsList({ server }: { server: string }) {
  const { can } = useWorkspaceAccess(server);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const list = useRead(async (signal) => {
    const spaces = await WorkspaceApi.spaces(server, signal);
    const rows = await WorkspaceApi.documents(server, filter, offset, signal);
    return { rows: rows.filter((row) => visibleInWorkspace(row, spaces)), more: !filter && rows.length === 30 };
  }, [server, filter, offset]);
  return <WorkspaceLayout server={server} area="documents" title="Documents" summary="Read and write shared knowledge."
    actions={can('MEMORIZE') && !adding ? <Button onClick={() => setAdding(true)}>New document</Button> : null}>
    {adding ? <Card title="New document"><DocumentEditor cancel={() => setAdding(false)} save={async (title, body) => {
      const row = await WorkspaceApi.createDocument(server, title, body);
      navigate(workspaceRoute(server, 'documents', row.id));
    }} /></Card> : null}
    <Card>
      <form className="tp-form-row" onSubmit={(event) => { event.preventDefault(); setFilter(draft.trim()); setOffset(0); }}>
        <label className="tp-field">Find a document<input className="ui-input" type="search" value={draft} maxLength={200}
          onChange={(event) => setDraft(event.currentTarget.value)} /></label>
        <Button type="submit" disabled={draft.trim().length === 1}>Search</Button>
        {filter ? <Button tone="quiet" onClick={() => { setDraft(''); setFilter(''); setOffset(0); }}>Clear search</Button> : null}
      </form>
    </Card>
    <Card title={filter ? 'Matching documents' : 'Recent documents'}>
      <WorkspaceReadState skeleton="rows" waiting={(list.waiting) && 'Loading documents…'} error={list.error} retry={list.retry}
        empty={list.data?.rows.length === 0 ? 'No visible documents match.' : undefined} />
      {list.data?.rows.length ? <ul className="tp-result-list">{list.data.rows.map((row) => <li className="tp-result" key={row.id}>
        <div className="tp-result-body"><Link className="tb-list-link" to={workspaceRoute(server, 'documents', row.id)}>{row.title}</Link>
          <p className="tp-meta">Revision {row.revision}{row.updatedAt ? <> · <DateLabel value={row.updatedAt} /></> : null}</p>
        </div>
      </li>)}</ul> : null}
      {offset || list.data?.more ? <div className="tp-pager">
        <Button tone="quiet" disabled={!offset || list.waiting} onClick={() => setOffset((n) => Math.max(0, n - 30))}>Previous</Button>
        <span>Page {offset / 30 + 1}</span>
        <Button tone="quiet" disabled={!list.data?.more} onClick={() => setOffset((n) => n + 30)}>Next</Button>
      </div> : null}
    </Card>
  </WorkspaceLayout>;
}

function DocumentDetail({ server, item, viewerId }: { server: string; item: string; viewerId: string }) {
  const { can } = useWorkspaceAccess(server);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [compareFrom, setCompareFrom] = useState('');
  const [compareTo, setCompareTo] = useState('');
  const [comparison, setComparison] = useState<{ from: number; to: number } | null>(null);
  const [restoring, setRestoring] = useState<{ source: DocRevision; expected: number } | null>(null);
  const restoreAction = useWorkspaceAction();
  const [comment, setComment] = useState('');
  const action = useWorkspaceAction();
  const current = useRead(async (signal) => {
    const spaces = await WorkspaceApi.spaces(server, signal);
    const row = await WorkspaceApi.document(server, item, signal);
    if (!visibleInWorkspace(row, spaces)) throw new Error('This document is not available.');
    return row;
  }, [server, item]);
  const available = !!current.data;
  const comments = useRead((signal) => available ? WorkspaceApi.comments(server, item, signal) : Promise.resolve([]), [server, item, available]);
  const revisions = useRead((signal) => available && history ? WorkspaceApi.revisions(server, item, signal) : Promise.resolve([]),
    [server, item, available, history, current.data?.revision]);
  const row = current.data;
  const diff = useRead((signal) => row && history && comparison
    ? WorkspaceApi.compareRevisions(server, item, comparison.from, comparison.to, signal)
    : Promise.resolve(null), [server, item, available, history, comparison]);
  const revisionOptions = revisions.data || [];
  const comparisonTo = compareTo || (row ? String(row.revision) : '');

  return <WorkspaceLayout server={server} area="documents" title={row?.title || 'Document'}
    summary={row ? 'Revision ' + row.revision : 'Community document'}
    actions={row ? <>
      <Button tone="quiet" onClick={() => setHistory(!history)}>{history ? 'Hide history' : 'Revision history'}</Button>
      {can('MEMORIZE') && !editing ? <Button onClick={() => setEditing(true)}>Edit document</Button> : null}
    </> : null}>
    <WorkspaceReadState waiting={current.waiting} error={current.error} retry={current.retry} />
    {row ? <Card title={editing ? 'Edit document' : undefined}>
      {editing ? <DocumentEditor initial={row} cancel={() => setEditing(false)} save={async (title, blocks) => {
        await WorkspaceApi.updateDocument(server, item, title, blocks, row.revision);
        setEditing(false);
        current.retry();
      }} /> : row.body.length ? <DocumentContent blocks={row.body} /> : <Notice>This document has no content yet.</Notice>}
    </Card> : null}
    {row && history ? <Card title="Revision history">
      <WorkspaceReadState waiting={revisions.waiting} error={revisions.error} retry={revisions.retry} />
      {revisionOptions.length > 1 ? <form className="tp-form-row" onSubmit={event => {
        event.preventDefault();
        if (compareFrom && comparisonTo && compareFrom !== comparisonTo)
          setComparison({ from: Number(compareFrom), to: Number(comparisonTo) });
      }}>
        <label className="tp-field">Compare from
          <select className="ui-input" value={compareFrom} onChange={event => setCompareFrom(event.target.value)} required>
            <option value="">Choose a revision</option>
            {revisionOptions.map(entry => <option key={entry.id} value={entry.revision}>Revision {entry.revision}</option>)}
          </select>
        </label>
        <label className="tp-field">Compare to
          <select className="ui-input" value={comparisonTo} onChange={event => setCompareTo(event.target.value)} required>
            {revisionOptions.map(entry => <option key={entry.id} value={entry.revision}>Revision {entry.revision}</option>)}
          </select>
        </label>
        <Button type="submit" disabled={!compareFrom || comparisonTo === compareFrom || diff.waiting && !!comparison}>Compare revisions</Button>
      </form> : null}
      {comparison ? <WorkspaceReadState waiting={diff.waiting} error={diff.error} retry={diff.retry} /> : null}
      {comparison && diff.data ? <section className="tp-stack" aria-label="Revision comparison">
        <h3>Revision {diff.data.from.revision} compared with {diff.data.to.revision}</h3>
        {diff.data.titleChanged ? <p>Title: {diff.data.from.title} → {diff.data.to.title}</p> : null}
        {!diff.data.titleChanged && !diff.data.changes.length ? <p>No changes between these revisions.</p> : null}
        {diff.data.changes.map(change => <div className="tw-revision" key={change.index}>
          <p>Block {change.index + 1} · {change.change}</p>
          {change.before ? <div><strong>Before</strong><DocumentContent blocks={[change.before]} /></div> : null}
          {change.after ? <div><strong>After</strong><DocumentContent blocks={[change.after]} /></div> : null}
        </div>)}
      </section> : null}
      {revisionOptions.map((revision) => <details className="tw-revision" key={revision.id}>
        <summary>Revision {revision.revision} · {revision.title} · <DateLabel value={revision.createdAt} /></summary>
        <DocumentContent blocks={revision.body} />
        {can('MEMORIZE') && !editing && revision.revision !== row.revision ? <Button tone="quiet"
          onClick={() => { restoreAction.clear(); setRestoring({ source: revision, expected: row.revision }); }}>
          Restore revision {revision.revision}
        </Button> : null}
      </details>)}
    </Card> : null}
    {restoring ? <Dialog open title={'Restore revision ' + restoring.source.revision + '?'}
      onClose={() => { if (!restoreAction.busy) setRestoring(null); }}>
      <p>This creates a new revision with the selected title and content. No revision is deleted.</p>
      {restoreAction.feedback}
      <div className="tp-actions">
        <Button tone="quiet" disabled={restoreAction.busy} onClick={() => setRestoring(null)}>Cancel</Button>
        <Button disabled={restoreAction.busy} onClick={() => void restoreAction.run(async () => {
          // Existing save checks the version the reader actually confirmed;
          // stale restore requests cannot silently overwrite a newer edit.
          await WorkspaceApi.updateDocument(server, item, restoring.source.title, restoring.source.body, restoring.expected);
          setRestoring(null);
          current.retry();
        })}>Restore as new revision</Button>
      </div>
    </Dialog> : null}
    {row ? <Card title="Comments">
      <WorkspaceReadState waiting={comments.waiting} error={comments.error} retry={comments.retry}
        empty={comments.data?.length === 0 ? 'No comments yet.' : undefined} />
      {comments.data?.length ? <ul className="tp-result-list">
        {comments.data.map((entry) => <li className="tp-result" key={entry.id}><div className="tp-result-body">
          <div className="tp-result-header"><strong>{entry.authorId === viewerId ? 'You' : 'Community member'}</strong>
            <DateLabel value={entry.createdAt} /></div>
          <p className="tp-description">{entry.body}</p>
          {entry.resolvedAt ? <span className="tp-meta">Resolved</span> : null}
        </div>{viewerId === entry.authorId || can('MANAGE_MESSAGES') ? <Button tone="quiet" disabled={action.busy}
          onClick={() => void action.run(async () => {
            await WorkspaceApi.resolveComment(server, item, entry.id, !entry.resolvedAt);
            comments.retry();
          })}>{entry.resolvedAt ? 'Reopen' : 'Resolve'}</Button> : null}</li>)}
      </ul> : null}
      {can('SEND_MESSAGES') ? <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault();
        if (!comment.trim()) return;
        void action.run(async () => {
          await WorkspaceApi.addComment(server, item, comment.trim());
          setComment(''); comments.retry();
        });
      }}>
        <label className="tp-field">Your comment<textarea className="ui-input" rows={2} maxLength={4000} value={comment}
          onChange={(event) => setComment(event.currentTarget.value)} /></label>
        <Button type="submit" disabled={action.busy || !comment.trim()}>Post comment</Button>
      </form> : null}
      {action.feedback}
    </Card> : null}
  </WorkspaceLayout>;
}
