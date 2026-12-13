import { useState, type FormEvent } from 'react';
import { communityTemplatesApi as templates, type ListedTemplate, type PublicTemplateLabels, type TemplateDocument, type TemplateLayout } from '../../platform/communityTemplatesApi';
import { communityRoute } from '../../platform/pagesApi';
import { navigate } from '../../platform/router';
import { loadPlaces } from '../../platform/places';
import { Button, Card, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { LoadState, PageLink, readable, useRead } from '../../screens/PageDirectory';

const captions = { text: 'Text', forum: 'Forum', voice: 'Voice', stage: 'Stage' };

function LayoutPreview({ layout }: { layout: TemplateLayout }) {
  const part = (category: number | null) => layout.channels.filter(channel => channel.category === category);
  const rows = [{ name: 'Uncategorised', channels: part(null) },
    ...layout.categories.map((row, index) => ({ name: row.name, channels: part(index) }))];
  return <div className="tb-stack">
    {rows.filter(row => row.channels.length).map((row, index) => <section key={index} className="tp-result-body">
      <strong>{row.name}</strong>
      <ul className="tp-result-list">
        {row.channels.map((channel, index) => <li className="tp-result" key={index}>
          <span>{channel.name}</span><span className="tp-meta">{captions[channel.type]}</span>
        </li>)}
      </ul>
    </section>)}
  </div>;
}

export function CommunityTemplateMarket({ signedIn }: { signedIn: boolean }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState({ query: '', page: 1 });
  const result = useRead(signal => templates.list(search.query, search.page, signal), [search.query, search.page]);
  const [choosing, setChoosing] = useState<ListedTemplate | null>(null);
  return <div className="tb-stack">
    <Card title="Free community templates">
      <p className="tp-description">Browse layouts people chose to share on this Trycord instance. Downloads are free and contain no membership, messages or server permissions.</p>
      <form className="tp-form-row" onSubmit={(event) => {
        event.preventDefault(); setSearch({ query: draft.trim(), page: 1 });
      }}>
        <label className="tp-field">Find a template<input className="ui-input" type="search" value={draft} maxLength={100}
          onChange={event => setDraft(event.currentTarget.value)} /></label>
        <Button type="submit">Search templates</Button>
      </form>
    </Card>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
      empty={result.data?.items.length === 0 ? 'No published templates match this search.' : undefined} />
    {result.data?.items.length ? <div className="tp-card-grid">
      {result.data.items.map((row) => <Card key={row.id} footer={<div className="tp-actions">
        <a className="ui-button ui-button--quiet tp-link" href={templates.downloadUrl(row.id)}
          download="trycord-community-template.json" aria-label={'Download JSON: ' + row.document.title}>Download JSON</a>
        {signedIn ? <Button onClick={() => setChoosing(row)} aria-label={'Use template: ' + row.document.title}>Use template</Button>
          : <PageLink to="/login">Sign in to use</PageLink>}
      </div>}>
        <div className="tp-card-title"><h2>{row.document.title}</h2></div>
        {row.document.summary ? <p className="tp-description">{row.document.summary}</p> : null}
        <p className="tp-meta">{row.document.layout.categories.length} categories · {row.document.layout.channels.length} channels</p>
        <details><summary>Preview layout</summary><LayoutPreview layout={row.document.layout} /></details>
      </Card>)}
    </div> : null}
    {search.page > 1 || result.data?.hasMore ? <nav className="tp-pager" aria-label="Template pages">
      <Button tone="quiet" disabled={result.waiting || search.page <= 1} onClick={() => setSearch(state => ({ ...state, page: state.page - 1 }))}>Previous</Button>
      <span>Page {search.page}</span>
      <Button tone="quiet" disabled={result.waiting || !result.data?.hasMore} onClick={() => setSearch(state => ({ ...state, page: state.page + 1 }))}>Next</Button>
    </nav> : null}
    {choosing ? <CreateFromTemplate key={choosing.id} row={choosing} close={() => setChoosing(null)} /> : null}
  </div>;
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
