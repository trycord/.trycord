import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { communityTemplatesApi as templates, type ListedTemplate, type PublicTemplateLabels, type TemplateImportPreview, type TemplateDocument, type TemplateLayout } from '../../platform/communityTemplatesApi';
import { ApiError } from '../../platform/api';
import { communityRoute } from '../../platform/pagesApi';
import { navigate } from '../../platform/router';
import { loadPlaces } from '../../platform/places';
import { Button, Card, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { LoadState, PageLink, readable, useRead } from '../../screens/PageDirectory';

import { LayoutPreview } from './CommunityTemplateLayoutPreview';
import { CommunityTemplateBuilder } from './CommunityTemplateBuilder';
import './community-template-browse.css';

const MAX_IMPORT_BYTES = 24 * 1024;
export function CommunityTemplateMarket({ signedIn }: { signedIn: boolean }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState({ query: '', page: 1 });
  const result = useRead(signal => templates.list(search.query, search.page, signal).then(list => ({
    ...list, available: true,
  })).catch((error: unknown) => {
    if (error instanceof ApiError && error.code === 'FEATURE_DISABLED') return { available: false, items: [], hasMore: false };
    throw error;
  }), [search.query, search.page]);
  const [choosing, setChoosing] = useState<ListedTemplate | null>(null);
  const [importing, setImporting] = useState(false);
  const [building, setBuilding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const searchHint = useId();
  const page = result.waiting || result.error ? null : result.data;
  const empty = page?.available === true && page.items.length === 0;
  const noMatches = empty && search.page === 1 && !!search.query;
  function clearSearch() {
    setDraft('');
    setSearch({ query: '', page: 1 });
    input.current?.focus();
  }
  return <div className="tb-stack">
    <Card>
      {result.data?.available !== false ? <form className="tp-form-row tp-directory-form" role="search" aria-label="Template search" onSubmit={(event) => {
        event.preventDefault();
        const query = draft.trim();
        if (search.page === 1 && search.query === query) result.retry();
        else setSearch({ query, page: 1 });
      }}>
        <div className="tp-directory-search">
          <label className="tp-field">Find a template<input ref={input} className="ui-input" type="search" value={draft} maxLength={100} aria-describedby={searchHint}
            onChange={event => setDraft(event.currentTarget.value)} placeholder="Name or description" /></label>
          <Button type="submit" aria-label="Search templates">Search</Button>
        </div>
        {search.query && !noMatches ? <Button type="button" tone="quiet" onClick={clearSearch}>
          Clear search
        </Button> : null}
        <span id={searchHint} className="tp-meta tp-template-search-hint">Search names and descriptions of publicly listed templates.</span>
      </form> : <Notice>Public templates are disabled on this instance.</Notice>}
      {signedIn ? <div className="tp-template-import">
        <p className="tp-meta">Build a layout or import a template to create a new private community.</p>
        <div className="tp-actions">
          <Button tone="quiet" onClick={() => setBuilding(true)}>Build a layout</Button>
          <Button tone="quiet" onClick={() => setImporting(true)}>Import template JSON</Button>
        </div>
      </div> : null}
    </Card>
    <LoadState waiting={result.waiting && 'Loading templates…'} error={result.error} retry={result.retry} />
    {empty ? <Card title={search.page > 1 ? 'No templates on this page' : noMatches ? 'No matching templates' : 'No templates published yet'}>
      <p className="tp-description" role="status">{search.page > 1
        ? 'Go back a page to keep browsing.'
        : noMatches ? <>No published templates match <strong>{search.query}</strong>.</>
          : 'Templates shared on this instance will appear here.'}</p>
      {noMatches ? <Button type="button" tone="quiet" onClick={clearSearch}>Show all templates</Button>
        : search.page === 1 && signedIn ? <Button type="button" tone="quiet" onClick={() => setBuilding(true)}>Build a private layout</Button>
          : null}
    </Card> : null}
    {page?.items.length ? <p className="tp-meta tp-template-result-count" role="status">
      Showing {page.items.length} {page.items.length === 1 ? 'template' : 'templates'} on page {search.page}
      {search.query ? <> for <strong>{search.query}</strong></> : null}.
    </p> : null}
    {page?.items.length ? <div className="tp-card-grid">
      {page.items.map((row) => <Card key={row.id} footer={<div className="tp-actions">
        <a className="ui-button ui-button--quiet tp-link" href={templates.downloadUrl(row.id)}
          download="trycord-community-template.json" aria-label={'Download JSON: ' + row.document.title}>Download JSON</a>
        {signedIn ? <Button onClick={() => setChoosing(row)} aria-label={'Use template: ' + row.document.title}>Use template</Button>
          : <PageLink to="/login?next=%2Fdiscover%2Ftemplates">Sign in to use</PageLink>}
      </div>}>
        <div className="tp-card-title"><h2>{row.document.title}</h2></div>
        {row.document.summary ? <p className="tp-description">{row.document.summary}</p> : null}
        <p className="tp-meta">{row.document.layout.categories.length} {row.document.layout.categories.length === 1 ? 'category' : 'categories'}
          {' · '}{row.document.layout.channels.length} {row.document.layout.channels.length === 1 ? 'channel' : 'channels'}</p>
        <details className="tp-template-preview"><summary>Preview layout</summary><LayoutPreview layout={row.document.layout} /></details>
      </Card>)}
    </div> : null}
    {result.data?.available !== false && (search.page > 1 || result.data?.hasMore) ? <nav className="tp-pager" aria-label="Template pages">
      <Button tone="quiet" disabled={result.waiting || search.page <= 1} onClick={() => setSearch(state => ({ ...state, page: state.page - 1 }))}>Previous</Button>
      <span>Page {search.page}</span>
      <Button tone="quiet" disabled={result.waiting || !result.data?.hasMore} onClick={() => setSearch(state => ({ ...state, page: state.page + 1 }))}>Next</Button>
    </nav> : null}
    {building ? <CommunityTemplateBuilder close={() => setBuilding(false)} /> : null}
    {importing ? <ImportTemplateFile close={() => setImporting(false)} /> : null}
    {choosing ? <CreateFromTemplate key={choosing.id} row={choosing} close={() => setChoosing(null)} /> : null}
  </div>;
}

function ImportTemplateFile({ close }: { close: () => void }) {
  const [source, setSource] = useState<{ raw: string; checked: TemplateImportPreview } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const closeDialog = useCallback(() => { if (!busy) close(); }, [busy, close]);
  async function pick(file: File | undefined) {
    if (busy) return;
    setSource(null); setProblem(''); setReviewed(false); setName('');
    if (!file) return;
    if (!file.size || file.size > MAX_IMPORT_BYTES) {
      setProblem('Choose a Trycord template JSON file up to 24 KB.');
      return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      const checked = await templates.previewImport(raw);
      setSource({ raw, checked }); setName(checked.document.title);
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !reviewed || !source || !name.trim()) return;
    setBusy(true); setProblem('');
    try {
      const created = await templates.importFile({ raw: source.raw, fingerprint: source.checked.fingerprint, name: name.trim() });
      void loadPlaces(true);
      navigate(communityRoute(created.serverId));
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <Dialog open wide title="Import a Trycord template" onClose={closeDialog}
    description="Only supported layout data is imported. This creates a separate, private community that does not appear in Discover or connect to federation.">
    <form className="tb-stack" onSubmit={(event) => void submit(event)}>
      <label className="tp-field">Trycord template JSON file<input className="ui-input" type="file"
        accept=".json,application/json" disabled={busy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          void pick(file);
        }} /></label>
      {busy && !source ? <p className="tp-meta" role="status">Validating this file…</p> : null}
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      {source ? <>
        <Card title="Validated import preview">
          <p className="tp-description"><strong>{source.checked.document.title}</strong></p>
          {source.checked.document.summary ? <p className="tp-description">{source.checked.document.summary}</p> : null}
          <LayoutPreview layout={source.checked.document.layout} />
        </Card>
        <label className="tp-field">New community name<input className="ui-input" value={name} onChange={event => setName(event.currentTarget.value)}
          required maxLength={64} disabled={busy} /></label>
        <label><input type="checkbox" checked={reviewed} disabled={busy} onChange={(event) => setReviewed(event.currentTarget.checked)} />
          {' '}I reviewed this layout and want to create a new private community.</label>
        <Button type="submit" disabled={busy || !reviewed || !name.trim()}>{busy ? 'Importing…' : 'Import as private community'}</Button>
      </> : null}
    </form>
  </Dialog>;
}

function CreateFromTemplate({ row, close }: { row: ListedTemplate; close: () => void }) {
  const [name, setName] = useState(row.document.title);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true); setProblem('');
    try {
      const created = await templates.use(row.id, name.trim());
      void loadPlaces(true);
      navigate(communityRoute(created.serverId));
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <Dialog open title={'Use ' + row.document.title} onClose={close}
    description="This creates a new, private community that is not listed in Discover. Nothing is joined or overwritten.">
    <form className="tb-stack" onSubmit={(event) => void submit(event)}>
      <label className="tp-field">New community name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
        required maxLength={64} disabled={busy} /></label>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      <Button type="submit" disabled={busy || !name.trim()}>Create private community</Button>
    </form>
  </Dialog>;
}

export function CommunityTemplateOwner({ serverId }: { serverId: string }) {
  const [open, setOpen] = useState(false);
  return <Card title="Community template">
    <p className="tp-description">Share a separate, free skeleton in this instance’s template marketplace.</p>
    <Button tone="quiet" aria-expanded={open} onClick={() => setOpen(current => !current)}>{open ? 'Hide template settings' : 'Manage template'}</Button>
    {open ? <OwnerTemplateEditor key={serverId} serverId={serverId} /> : null}
  </Card>;
}

function OwnerTemplateEditor({ serverId }: { serverId: string }) {
  const result = useRead(signal => templates.manage(serverId, signal), [serverId]);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const listing = result.data?.listing;
  async function change(action: () => Promise<unknown>, message: string) {
    if (busy) return;
    setBusy(true); setStatus(null);
    try {
      await action();
      setStatus({ ok: true, message }); setRemoving(false); result.retry();
    } catch (error) { setStatus({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }
  return <div className="tb-stack">
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {status ? <Notice tone={status.ok ? 'good' : 'bad'}>{status.message}</Notice> : null}
    {listing ? <>
      <p className="tp-meta">{listing.active && result.data?.marketEnabled ? 'Published template: ' : 'Inactive listing: '}<strong>{listing.document.title}</strong></p>
      {listing.active && result.data?.marketEnabled ? <a href={templates.downloadUrl(listing.id)} download="trycord-community-template.json">Download the published JSON</a> : null}
      {removing ? <div className="tb-stack">
        <p>This removes the template from the marketplace and stops future downloads. Copies already downloaded are unaffected.</p>
        <div className="tp-actions"><Button tone="quiet" onClick={() => setRemoving(false)} disabled={busy}>Cancel</Button>
          <Button tone="danger" disabled={busy} onClick={() => void change(() => templates.unpublish(serverId), 'Template unpublished.')}>Confirm unpublish</Button></div>
      </div> : <div><Button tone="quiet" disabled={busy} onClick={() => setRemoving(true)}>Unpublish template</Button></div>}
    </> : null}
    {!result.data ? null : !result.data.marketEnabled
      ? <Notice>Public template publishing is disabled on this instance.</Notice> : !result.data.publicSource
      ? <Notice>Only active public communities can publish templates. No Discover listing is needed. A private community cannot be used as a source.</Notice>
      : result.data.layout.channels.length
        ? <TemplateDraft key={result.data.fingerprint + (listing?.id || '')} layout={result.data.layout} listing={listing?.document} busy={busy}
          reload={result.retry} publish={(title, summary, labels) => {
            const fingerprint = result.data?.fingerprint;
            if (fingerprint) void change(() => templates.publish(serverId, { title, summary, fingerprint, labels }), 'Template published.');
          }} />
        : <Notice>There are no eligible channels. Channels whose permissions restrict the default role are omitted.</Notice>}
  </div>;
}

function TemplateDraft({ layout, listing, busy, reload, publish }: {
  layout: TemplateLayout; listing?: TemplateDocument; busy: boolean;
  reload: () => void; publish: (title: string, summary: string, labels: PublicTemplateLabels) => void;
}) {
  const [title, setTitle] = useState(listing?.title || '');
  const [summary, setSummary] = useState(listing?.summary || '');
  const [confirmed, setConfirmed] = useState(false);
  const [labels, setLabels] = useState<PublicTemplateLabels>({
    categories: layout.categories.map((row, i) => listing?.layout.categories[i]?.name === row.name ? '' : listing?.layout.categories[i]?.name || ''),
    channels: layout.channels.map((row, i) => {
      const previous = listing?.layout.channels[i];
      return previous?.type === row.type && previous.category === row.category && previous.name !== row.name ? previous.name : '';
    }),
  });
  const cleanLabels = { categories: labels.categories.map(value => value.trim()), channels: labels.channels.map(value => value.trim()) };
  const labelsValid = [...cleanLabels.categories, ...cleanLabels.channels].every(value =>
    !value || /^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u.test(value));
  const previewLayout = {
    categories: layout.categories.map((row, i) => ({ ...row, name: cleanLabels.categories[i] || row.name })),
    channels: layout.channels.map((row, i) => ({ ...row, name: cleanLabels.channels[i] || row.name })),
  };
  function changeLabel(kind: keyof PublicTemplateLabels, index: number, value: string) {
    setLabels(previous => ({ ...previous, [kind]: previous[kind].map((current, i) => i === index ? value : current) }));
    setConfirmed(false);
  }
  return <form className="tb-stack" onSubmit={(event) => {
    event.preventDefault();
    if (!busy && confirmed && title.trim() && labelsValid) publish(title.trim(), summary.trim(), cleanLabels);
  }}>
    <Notice>This template is separate from the community. Publishing makes the form text and the layout below public. Do not include private details, links or mentions. Source names, descriptions, people, messages, invites, roles and permissions are not copied.</Notice>
    <label className="tp-field">Public template name<input className="ui-input" value={title} maxLength={64} required disabled={busy}
      onChange={(event) => { setTitle(event.currentTarget.value); setConfirmed(false); }} /></label>
    <label className="tp-field">Public listing description (optional)<textarea className="ui-input" value={summary} maxLength={300} disabled={busy}
      onChange={(event) => { setSummary(event.currentTarget.value); setConfirmed(false); }} /></label>
    <details>
      <summary>Optional public layout labels</summary>
      <p className="tp-description">These labels start with generic names. Type only labels you want to make public: up to 32 letters, numbers, single spaces or hyphens. No links or mentions.</p>
      <div className="tb-stack">
        {(['categories', 'channels'] as const).map(kind => layout[kind].map((row, i) => <label key={kind + i} className="tp-field">
          {kind === 'categories' ? 'Category' : 'Channel'} label for {row.name}
          <input className="ui-input" value={labels[kind][i]} placeholder={row.name} maxLength={32} disabled={busy}
            onChange={event => changeLabel(kind, i, event.currentTarget.value)} />
        </label>))}
      </div>
    </details>
    {!labelsValid ? <Notice tone="bad">Public labels can use only letters, numbers, single spaces or hyphens.</Notice> : null}
    <Card title="Public download preview">
      <p className="tp-description"><strong>{title.trim() || 'Template name'}</strong></p>
      {summary.trim() ? <p className="tp-description">{summary.trim()}</p> : null}
      <LayoutPreview layout={previewLayout} />
    </Card>
    <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.currentTarget.checked)} />
      {' '}I reviewed this separate template and want to publish it for free.</label>
    <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={reload}>Reload preview</Button>
      <Button type="submit" disabled={busy || !confirmed || !title.trim() || !labelsValid}>{listing ? 'Update public template' : 'Publish public template'}</Button></div>
  </form>;
}
