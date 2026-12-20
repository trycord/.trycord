import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { communityTemplatesApi, type TemplateDocument, type TemplateImportPreview, type TemplateLayout } from '../../platform/communityTemplatesApi';
import { communityRoute } from '../../platform/pagesApi';
import { loadPlaces } from '../../platform/places';
import { navigate } from '../../platform/router';
import { readable } from '../../screens/PageDirectory';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { captions, LayoutPreview } from './CommunityTemplateLayoutPreview';
import './community-template-builder.css';

type Category = { id: string; name: string };
type Channel = { id: string; name: string; type: TemplateLayout['channels'][number]['type']; category: string };
type DragItem = { kind: 'category' | 'channel'; id: string };
const root = '';
const maxCategories = 20;
const maxChannels = 60;

function move<T extends { id: string }>(rows: T[], id: string, before?: string) {
  const part = rows.find(row => row.id === id);
  if (!part || before === id) return rows;
  const next = rows.filter(row => row.id !== id);
  const target = before === undefined ? next.length : next.findIndex(row => row.id === before);
  if (target < 0) return rows;
  return [...next.slice(0, target), part, ...next.slice(target)];
}

function nudge<T extends { id: string }>(rows: T[], id: string, direction: -1 | 1) {
  const at = rows.findIndex(row => row.id === id);
  const next = at + direction;
  if (at < 0 || next < 0 || next >= rows.length) return rows;
  return move(rows, id, rows[direction < 0 ? next : next + 1]?.id);
}

export function CommunityTemplateBuilder({ close }: { close: () => void }) {
  const [name, setName] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [channels, setChannels] = useState<Channel[]>([{ id: 'initial', name: 'general', type: 'text', category: root }]);
  const [review, setReview] = useState<{ raw: string; preview: TemplateImportPreview } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const busyNow = useRef(false);
  const nextId = useRef(0);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (review) reviewHeading.current?.focus(); }, [review]);

  function addCategory() {
    const id = 'category-' + ++nextId.current;
    setCategories(rows => rows.length < maxCategories ? [...rows, { id, name: '' }] : rows);
  }
  function addChannel(category: string) {
    const id = 'channel-' + ++nextId.current;
    setChannels(rows => rows.length < maxChannels ? [...rows, { id, name: '', type: 'text', category }] : rows);
  }
  function updateChannel(id: string, patch: Partial<Pick<Channel, 'category' | 'name' | 'type'>>) {
    setChannels(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  function removeCategory(id: string) {
    setCategories(rows => rows.filter(row => row.id !== id));
    setChannels(rows => rows.map(row => row.category === id ? { ...row, category: root } : row));
    setAnnouncement('Category removed. Its channels are now uncategorised.');
  }
  function dragStart(event: DragEvent, item: DragItem) {
    if (busyNow.current) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', item.id);
    setDragging(item);
  }
  function allowDrop(event: DragEvent, kind: DragItem['kind']) {
    if (dragging?.kind !== kind || busyNow.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
  }
  function dropChannel(event: DragEvent, category: string, before?: string) {
    if (dragging?.kind !== 'channel' || busyNow.current) return;
    event.preventDefault();
    event.stopPropagation();
    const id = dragging.id;
    setChannels(rows => move(rows.map(row => row.id === id ? { ...row, category } : row), id, before));
    setAnnouncement('Channel moved.');
    setDragging(null);
  }
  function dropCategory(event: DragEvent, before: string) {
    if (dragging?.kind !== 'category' || busyNow.current) return;
    event.preventDefault();
    event.stopPropagation();
    const id = dragging.id;
    setCategories(rows => move(rows, id, before));
    setAnnouncement('Category moved.');
    setDragging(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyNow.current || (review && !confirmed)) return;
    busyNow.current = true;
    setBusy(true);
    setProblem('');
    try {
      if (review) {
        const created = await communityTemplatesApi.importFile({
          raw: review.raw, fingerprint: review.preview.fingerprint, name: review.preview.document.title,
        });
        void loadPlaces(true);
        navigate(communityRoute(created.serverId));
        close();
      } else {
        const categoryPositions = new Map(categories.map((category, index) => [category.id, index]));
        const document: TemplateDocument = {
          format: 'trycord-community-template', version: 1, title: name.trim(), summary: '',
          layout: {
            categories: categories.map(category => ({ name: category.name.trim() })),
            channels: channels.map(channel => ({
              name: channel.name.trim(), type: channel.type, category: categoryPositions.get(channel.category) ?? null,
            })),
          },
        };
        const raw = JSON.stringify(document);
        setReview({ raw, preview: await communityTemplatesApi.previewImport(raw) });
        setConfirmed(false);
      }
    } catch (error) { setProblem(readable(error)); }
    finally { busyNow.current = false; setBusy(false); }
  }
  const groups = [{ id: root, name: 'Uncategorised' }, ...categories];
  const canReview = name.trim() && channels.length > 0
    && categories.every(row => row.name.trim()) && channels.every(row => row.name.trim());

  return <Dialog open wide title="Build a community layout"
    description="Design categories and channels, then review the layout before creating a private community. Nothing is published."
    onClose={() => { if (!busyNow.current) close(); }}>
    <form className="tb-stack tc-layout-builder" onSubmit={event => void submit(event)}>
      {problem ? <Notice tone="bad">{problem}</Notice> : null}
      {review ? <>
        <section aria-label="Validated layout">
          <h3 ref={reviewHeading} tabIndex={-1}>Validated layout</h3><p>{review.preview.document.title}</p>
          <LayoutPreview layout={review.preview.document.layout} />
        </section>
        <label><input type="checkbox" checked={confirmed} disabled={busy}
          onChange={event => setConfirmed(event.currentTarget.checked)} /> Create a separate private, unlisted community.</label>
        <div className="tp-actions">
          <Button tone="quiet" disabled={busy} onClick={() => { setReview(null); setConfirmed(false); setProblem(''); }}>Back to editing</Button>
          <Button type="submit" disabled={!confirmed || busy}>{busy ? 'Creating…' : 'Create private community'}</Button>
        </div>
      </> : <>
        <label className="tp-field">New community name<input className="ui-input" value={name}
          required maxLength={64} disabled={busy} onChange={event => setName(event.currentTarget.value)} /></label>
        <p className="tp-meta">Drag using the handles, or use the move buttons and category selectors.</p>
        <div className="tb-stack">
          {groups.map((category, groupIndex) => {
            const members = channels.filter(channel => channel.category === category.id);
            return <section className="tc-layout-group" key={category.id} aria-label={category.name || 'New category'}
              onDragOver={event => allowDrop(event, category.id && dragging?.kind === 'category' ? 'category' : 'channel')}
              onDrop={event => dragging?.kind === 'category' && category.id ? dropCategory(event, category.id) : dropChannel(event, category.id)}>
              {category.id ? <div className="tc-layout-row">
                <span draggable={!busy} className="tc-layout-handle" aria-hidden="true"
                  onDragStart={event => dragStart(event, { kind: 'category', id: category.id })} onDragEnd={() => setDragging(null)}>⋮⋮</span>
                <label className="tp-field">Category name<input className="ui-input" value={category.name}
                  required maxLength={32} disabled={busy} onChange={event => {
                    const value = event.currentTarget.value;
                    setCategories(rows => rows.map(row => row.id === category.id ? { ...row, name: value } : row));
                  }} /></label>
                <div className="tp-actions">
                  <Button tone="quiet" disabled={busy || groupIndex <= 1} aria-label={`Move category ${category.name} up`}
                    onClick={() => { setCategories(rows => nudge(rows, category.id, -1)); setAnnouncement('Category moved up.'); }}>↑</Button>
                  <Button tone="quiet" disabled={busy || groupIndex === categories.length} aria-label={`Move category ${category.name} down`}
                    onClick={() => { setCategories(rows => nudge(rows, category.id, 1)); setAnnouncement('Category moved down.'); }}>↓</Button>
                  <Button tone="quiet" disabled={busy} aria-label={`Remove category ${category.name}`}
                    onClick={() => removeCategory(category.id)}>Remove</Button>
                </div>
              </div> : <h3>Uncategorised</h3>}
              {members.map((channel, index) => <div className="tc-layout-row tc-layout-channel" key={channel.id}
                onDragOver={event => allowDrop(event, 'channel')} onDrop={event => dropChannel(event, category.id, channel.id)}>
                <span draggable={!busy} className="tc-layout-handle" aria-hidden="true"
                  onDragStart={event => dragStart(event, { kind: 'channel', id: channel.id })} onDragEnd={() => setDragging(null)}>⋮⋮</span>
                <label className="tp-field">Channel name<input className="ui-input" value={channel.name}
                  required maxLength={32} disabled={busy} onChange={event => updateChannel(channel.id, { name: event.currentTarget.value })} /></label>
                <label className="tp-field">Type<select aria-label="Channel type" className="ui-input" value={channel.type}
                  disabled={busy} onChange={event => updateChannel(channel.id, { type: event.currentTarget.value as Channel['type'] })}>
                  {Object.entries(captions).map(([type, caption]) => <option value={type} key={type}>{caption}</option>)}
                </select></label>
                <label className="tp-field">Category<select aria-label="Channel category" className="ui-input" value={channel.category}
                  disabled={busy} onChange={event => updateChannel(channel.id, { category: event.currentTarget.value })}>
                  {groups.map(group => <option value={group.id} key={group.id}>{group.name || 'New category'}</option>)}
                </select></label>
                <div className="tp-actions">
                  <Button tone="quiet" disabled={busy || index === 0} aria-label={`Move channel ${channel.name} up`}
                    onClick={() => { setChannels(rows => move(rows, channel.id, members[index - 1]?.id)); setAnnouncement('Channel moved up.'); }}>↑</Button>
                  <Button tone="quiet" disabled={busy || index === members.length - 1} aria-label={`Move channel ${channel.name} down`}
                    onClick={() => { setChannels(rows => move(rows, channel.id, members[index + 2]?.id)); setAnnouncement('Channel moved down.'); }}>↓</Button>
                  <Button tone="quiet" disabled={busy} aria-label={`Remove channel ${channel.name}`}
                    onClick={() => setChannels(rows => rows.filter(row => row.id !== channel.id))}>Remove</Button>
                </div>
              </div>)}
              <Button tone="quiet" disabled={busy || channels.length >= maxChannels}
                onClick={() => addChannel(category.id)}>Add channel</Button>
            </section>;
          })}
        </div>
        <div className="tp-actions">
          <Button tone="quiet" disabled={busy || categories.length >= maxCategories} onClick={addCategory}>Add category</Button>
          <Button type="submit" disabled={busy || !canReview}>{busy ? 'Checking…' : 'Review layout'}</Button>
        </div>
        <p role="status" className="tp-meta">{announcement}</p>
      </>}
    </form>
  </Dialog>;
}
