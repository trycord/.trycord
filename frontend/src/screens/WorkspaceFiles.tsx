import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { navigate } from '../platform/router';
import { downloadFilename, fileLibraryRoute, fileSize, WorkspaceFilesApi, type WorkspaceFile } from '../platform/workspaceFilesApi';
import type { WorkspaceArea } from '../platform/workspaceApi';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { PageLink, readable, useRead } from './PageDirectory';
import { WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess } from './WorkspaceLayout';
import './workspace-files.css';

export function canRemoveWorkspaceFile(file: WorkspaceFile, viewerId: string, managesMessages: boolean): boolean {
  return managesMessages || (!!viewerId && String(file.uploadedBy) === String(viewerId));
}

function FileDate({ value }: { value: string }) {
  const instant = new Date(value);
  return Number.isFinite(instant.valueOf()) ? <time dateTime={instant.toISOString()}>
    {instant.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time> : <>Date not reported</>;
}

function saveBlob(blob: Blob, fileName: string) {
  const href = URL.createObjectURL(blob);
  const target = document.createElement('a');
  target.href = href;
  target.download = downloadFilename(fileName);
  document.body.append(target);
  target.click();
  target.remove();
  // Some browsers start the actual transfer on the next event-loop turn.
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

function FileUploader({ upload, cancel }: { upload: (file: File) => Promise<void>; cancel: () => void }) {
  const [picked, setPicked] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  function choose(list: FileList | null) {
    if (busy || !list) return;
    if (list.length !== 1) { setProblem('Choose one file at a time.'); return; }
    const candidate = list[0];
    if (!candidate?.size) { setPicked(null); setProblem('Choose a file that isn’t empty.'); return; }
    setPicked(candidate);
    setProblem(null);
  }
  function drag(event: DragEvent) {
    if (busy || !Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropping(true);
  }
  function drop(event: DragEvent) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    setDropping(false);
    choose(event.dataTransfer.files);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !picked) return;
    setBusy(true);
    setProblem(null);
    try { await upload(picked); }
    catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <Card title="Upload to this community">
    <form className="tp-stack" aria-busy={busy} onSubmit={(event) => void submit(event)}>
      <p className="tp-description">Members of this community can see and download files stored here.</p>
      <label className={'tw-file-drop' + (dropping ? ' is-dropping' : '')} onDragOver={drag}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }} onDrop={drop}>
        <span><Icon name="upload" size={16} /> Choose a file or drop it here</span>
        <input aria-label="Choose a file" type="file" disabled={busy} onChange={(event) => {
          choose(event.currentTarget.files);
          event.currentTarget.value = '';
        }} />
      </label>
      {picked ? <p className="tw-file-summary"><strong>{picked.name}</strong> · {fileSize(picked.size)}</p> : null}
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button type="submit" disabled={!picked || busy}>{busy ? 'Uploading…' : 'Upload file'}</Button></div>
    </form>
  </Card>;
}

interface FilesPageProps {
  server: string;
  item?: string;
  viewerId: string;
  area?: WorkspaceArea;
}

export function WorkspaceFiles({ server, item, viewerId, area }: FilesPageProps) {
  const { can, overview } = useWorkspaceAccess(server);
  const library = useRead((signal) => WorkspaceFilesApi.list(server, signal), [server]);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [active, setActive] = useState<WorkspaceFile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), [server, item]);
  const find = query.trim().toLocaleLowerCase();
  const listed = library.data || [];
  const results = listed.filter((row) => !find || (row.name + ' ' + row.mime).toLocaleLowerCase().includes(find));
  const file = item ? listed.find((row) => row.id === item) : null;
  const canRemove = (row: WorkspaceFile) => canRemoveWorkspaceFile(row, viewerId, can('MANAGE_MESSAGES'));

  async function download(row: WorkspaceFile) {
    if (busy) return;
    setBusy('download:' + row.id); setProblem(null); setNotice(null);
    const controller = new AbortController();
    transfer.current = controller;
    try {
      const blob = await WorkspaceFilesApi.download(server, row.id, controller.signal);
      if (!controller.signal.aborted) {
        saveBlob(blob, row.name);
        setNotice('Download started.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setProblem(readable(error));
    } finally { transfer.current = null; setBusy(null); }
  }
  async function remove(row: WorkspaceFile) {
    if (busy) return;
    setBusy('remove:' + row.id); setProblem(null); setNotice(null);
    try {
      const answer = await WorkspaceFilesApi.remove(server, row.id);
      if (answer.ok !== true) throw new Error('The instance did not confirm removal.');
      setActive(null);
      if (item) navigate(fileLibraryRoute(server));
      else { library.retry(); setNotice('File removed.'); }
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(null); }
  }

  function tools(row: WorkspaceFile, detail = false) {
    return <div className="tp-actions tw-file-actions">
      <Button tone="quiet" disabled={busy !== null} aria-label={detail ? 'Download file' : 'Download ' + row.name}
        onClick={() => void download(row)}>{busy === 'download:' + row.id ? 'Downloading…' : 'Download'}</Button>
      {canRemove(row) ? <Button tone="danger" disabled={busy !== null} aria-label={detail ? 'Remove file' : 'Remove ' + row.name}
        onClick={() => { setProblem(null); setNotice(null); setActive(row); }}>Remove</Button> : null}
    </div>;
  }

  return <WorkspaceLayout server={server} area={area} title={file?.name || 'Files'}
    summary={item ? 'A file stored in this community’s workspace.' : 'Find and download files stored for members of this community.'}
    actions={item ? <PageLink to={fileLibraryRoute(server)}>All files</PageLink> : <div className="tp-actions">
      {can('SEND_MESSAGES') && !adding ? <Button onClick={() => { setAdding(true); setProblem(null); setNotice(null); }}>Upload a file</Button> : null}
      <Button tone="quiet" disabled={library.waiting} onClick={library.retry}>Refresh files</Button>
    </div>}>
    {adding ? <FileUploader cancel={() => setAdding(false)} upload={async (selection) => {
      const uploaded = await WorkspaceFilesApi.upload(server, selection);
      if (!uploaded.id || (overview.data?.id && uploaded.serverId !== overview.data.id)) {
        throw new Error('The instance did not confirm the upload.');
      }
      setAdding(false);
      library.retry();
      setNotice('Uploaded ' + uploaded.name + '.');
    }} /> : null}
    {notice ? <Notice tone="good">{notice}</Notice> : null}
    {problem && !active ? <Notice tone="bad">{problem}</Notice> : null}
    <WorkspaceReadState skeleton="rows" waiting={(library.waiting) && 'Loading files…'} error={library.error} retry={library.retry} />
    {!library.waiting && library.data && item ? file ? <Card title="File details" footer={tools(file, true)}>
      <dl className="tw-file-facts">
        <div><dt>Size</dt><dd>{fileSize(file.size)}</dd></div>
        <div><dt>Type</dt><dd>{file.mime || 'Unknown'}</dd></div>
        <div><dt>Uploaded</dt><dd><FileDate value={file.createdAt} /></dd></div>
        <div><dt>Added by</dt><dd>{file.uploadedBy === viewerId ? 'You' : 'A community member'}</dd></div>
      </dl>
    </Card> : <Notice>This file is not in this community’s library.</Notice> : null}
    {!library.waiting && library.data && !item ? <Card title="Community files">
      {listed.length ? <label className="tp-field tw-files-search">Filter files
        <input type="search" className="ui-input" value={query} placeholder="Search by name or type"
          onChange={(event) => setQuery(event.currentTarget.value)} />
      </label> : null}
      {results.length ? <ul className="tp-result-list">
        {results.map((row) => <li className="tp-result tw-file-row" key={row.id}>
          <span className="tp-result-icon"><Icon name="file" size={18}/></span>
          <div className="tp-result-body tw-file-copy">
            <Link className="tb-list-link" to={fileLibraryRoute(server, row.id)}><strong>{row.name}</strong></Link>
            <span className="tp-meta">{fileSize(row.size)} · <FileDate value={row.createdAt} /></span>
          </div>{tools(row)}
        </li>)}
      </ul> : <WorkspaceReadState empty={listed.length ? 'No files match this filter.' : 'No files here yet.'} />}
    </Card> : null}
    {active ? <Dialog open title="Remove this file?" description="This removes the file for everyone in the community."
      onClose={() => { if (!busy) { setActive(null); setProblem(null); } }}
      actions={<><Button tone="quiet" disabled={busy !== null} onClick={() => { setActive(null); setProblem(null); }}>Cancel</Button>
        <Button tone="danger" disabled={busy !== null} onClick={() => void remove(active)}>{busy ? 'Removing…' : 'Remove file'}</Button></>}>
      <p className="tw-file-summary">{active.name}</p>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
    </Dialog> : null}
  </WorkspaceLayout>;
}
