import { useRef, useState, type CSSProperties } from 'react';
import { backendUrl } from '../../platform/config';
import { PagesApi, type PersonalSpace, type SpaceAudience, type SpaceWidget } from '../../platform/pagesApi';
import { Button, Notice } from '../../ui/primitives';
import './personal-space.css';

const audiences: Record<SpaceAudience, string> = { public: 'Anyone signed in who can view your profile', friends: 'Friends', private: 'Only me' };

function safeLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function PersonalSpaceView({ space, owner = false, preview = false }: { space?: PersonalSpace; owner?: boolean; preview?: boolean }) {
  if (!space?.widgets.length) return preview ? <p className="tc-personal-space-empty">No widgets match this preview.</p> : null;
  return <section className="tc-personal-space" data-palette={space.palette} aria-label={preview ? 'Space preview' : 'Personal space'}>
    <h2>{preview ? 'Space preview' : 'Personal space'}</h2>
    <div className="tc-personal-space-widgets" data-layout={space.layout}>
      {space.widgets.map(widget => {
        const url = widget.kind === 'link' ? safeLink(widget.content) : null;
        return <article className="tc-space-widget" key={widget.id}>
          <div className="tc-space-widget-head"><h3>{widget.title || 'Untitled widget'}</h3>
            {owner && widget.audience && widget.audience !== 'public' ? <small>{audiences[widget.audience]}</small> : null}</div>
          {widget.kind === 'text' ? <p>{widget.content}</p> : url ?
            <a href={url} aria-label={new URL(url).hostname + " (opens in a new tab)"} target="_blank" rel="noopener noreferrer">{new URL(url).hostname}</a>
            : <p>Enter a valid HTTPS link.</p>}
        </article>;
      })}
    </div>
  </section>;
}

function draftFrom(key: string, initial: PersonalSpace): PersonalSpace {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return initial;
    const value = JSON.parse(raw) as PersonalSpace;
    if (value.version !== 1 || !['stack','grid'].includes(value.layout) || !['obsidian','cinder','mist'].includes(value.palette)
      || !Array.isArray(value.widgets) || value.widgets.length > 8 || value.widgets.some(w =>
        !w || !['text','link'].includes(w.kind) || typeof w.id !== 'string' || typeof w.title !== 'string' ||
        typeof w.content !== 'string' || !w.audience || !Object.hasOwn(audiences, w.audience)
      ) || new Set(value.widgets.map(w => w.id)).size !== value.widgets.length) return initial;
    return value;
  } catch { return initial; }
}

export function ProfileStudio({ accountId, initial }: { accountId: string; initial: PersonalSpace }) {
  const key = 'trycord.personal-space.draft:' + backendUrl() + ':' + accountId;
  const [draft, setDraft] = useState(() => draftFrom(key, initial));
  const [published, setPublished] = useState(initial);
  const [history, setHistory] = useState<PersonalSpace[]>([]);
  const [future, setFuture] = useState<PersonalSpace[]>([]);
  const [previewAs, setPreviewAs] = useState<'owner' | 'friend' | 'visitor'>('visitor');
  const [narrow, setNarrow] = useState(false);
  const workbench = useRef<HTMLDivElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState(initial.widgets[0]?.id ?? '');
  const [mobilePane, setMobilePane] = useState<'canvas' | 'library' | 'inspector'>('canvas');
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [librarySize, setLibrarySize] = useState(220);
  const [inspectorSize, setInspectorSize] = useState(320);
  const [dragged, setDragged] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ good: boolean; message: string } | null>(null);
  const selected = draft.widgets.find(widget => widget.id === selection) ?? draft.widgets[0];
  const dirty = JSON.stringify(draft) !== JSON.stringify(published);
  const valid = draft.widgets.every(w => w.title.trim() && (w.kind === 'text' ? !!w.content.trim() : !!safeLink(w.content)));
  const visible = { ...draft, widgets: draft.widgets.filter(w => previewAs === 'owner' || w.audience === 'public' || (previewAs === 'friend' && w.audience === 'friends')) };

  function update(next: PersonalSpace) {
    setHistory(previous => [...previous.slice(-23), draft]); setFuture([]); setDraft(next); setNotice(null);
  }
  function changeWidget(id: string, patch: Partial<SpaceWidget>) {
    update({ ...draft, widgets: draft.widgets.map(widget => widget.id === id ? { ...widget, ...patch } : widget) });
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= draft.widgets.length || to >= draft.widgets.length) return;
    const widgets = [...draft.widgets];
    const [item] = widgets.splice(from, 1);
    if (item) { widgets.splice(to, 0, item); update({ ...draft, widgets }); }
  }
  function add(kind: SpaceWidget['kind']) {
    if (draft.widgets.length >= 8) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
    update({ ...draft, widgets: [...draft.widgets, { id, kind, title: '', content: '', audience: 'private' }] });
    inspect(id);
  }
  function inspect(id: string) {
    setSelection(id);
    setInspectorOpen(true);
    // Stacked layouts can place the editor below the preview; move keyboard
    // and screen-reader focus to the selected widget rather than offscreen.
    if ((workbench.current?.clientWidth ?? 0) < 910) {
      setMobilePane('inspector');
      requestAnimationFrame(() => titleField.current?.focus());
    }
  }
  function saveDraft() {
    try {
      localStorage.setItem(key, JSON.stringify(draft));
      setNotice({ good: true, message: 'Draft saved in this browser. Visitors still see the published version.' });
    } catch { setNotice({ good: false, message: 'This browser could not save the draft.' }); }
  }
  async function publish() {
    setBusy(true); setNotice(null);
    try {
      const result = await PagesApi.publishPersonalSpace(draft);
      setDraft(result); setPublished(result); setHistory([]); setFuture([]);
      try { localStorage.removeItem(key); } catch { /* Publication already succeeded. */ }
      setNotice({ good: true, message: 'Personal space published.' });
    } catch (error) {
      setNotice({ good: false, message: error instanceof Error ? error.message : 'Could not publish your personal space.' });
    } finally { setBusy(false); }
  }
  return <div className="tc-profile-studio ef-studio">
    <div className="ef-studio-bar">
      <div className="tc-profile-studio-actions" aria-label="Editing tools">
        <Button type="button" tone="quiet" className="ef-studio-desktop-toggle" aria-expanded={libraryOpen} aria-controls="ef-studio-library" onClick={() => setLibraryOpen(!libraryOpen)}>Components</Button>
        <Button type="button" tone="quiet" className="ef-studio-desktop-toggle" aria-expanded={inspectorOpen} aria-controls="ef-studio-inspector" onClick={() => setInspectorOpen(!inspectorOpen)}>Properties</Button>
        <Button type="button" tone="quiet" disabled={busy || !history.length} onClick={() => { const prior = history.at(-1); if (prior) { setHistory(history.slice(0, -1)); setFuture([...future, draft]); setDraft(prior); setNotice(null); } }}>Undo</Button>
        <Button type="button" tone="quiet" disabled={busy || !future.length} onClick={() => { const next = future.at(-1); if (next) { setFuture(future.slice(0, -1)); setHistory([...history, draft]); setDraft(next); setNotice(null); } }}>Redo</Button>
      </div>
      <div className="tc-profile-studio-actions" aria-label="Publishing">
        <span className="tp-meta">{dirty ? 'Unpublished changes' : 'Up to date'}</span>
        <Button type="button" tone="quiet" disabled={!dirty || busy} onClick={saveDraft}>Save draft on this device</Button>
        <Button type="button" disabled={!dirty || !valid || busy} onClick={() => void publish()}>{busy ? 'Publishing…' : 'Publish space'}</Button>
      </div>
    </div>
    {!valid ? <p className="tp-meta">Give each widget a title and text or a complete HTTPS link before publishing.</p> : null}
    {notice ? <div role="status"><Notice tone={notice.good ? 'good' : 'bad'}>{notice.message}</Notice></div> : null}
    <nav className="ef-studio-mobile-panes" aria-label="Profile Studio panels">
      <Button type="button" tone="quiet" aria-controls="ef-studio-library" aria-pressed={mobilePane === 'library'} onClick={() => { setLibraryOpen(true); setMobilePane('library'); }}>Components</Button>
      <Button type="button" tone="quiet" aria-controls="ef-studio-canvas" aria-pressed={mobilePane === 'canvas'} onClick={() => setMobilePane('canvas')}>Canvas</Button>
      <Button type="button" tone="quiet" aria-controls="ef-studio-inspector" aria-pressed={mobilePane === 'inspector'} onClick={() => { setInspectorOpen(true); setMobilePane('inspector'); }}>Properties</Button>
    </nav>
    <div ref={workbench} className="ef-studio-workbench" data-library={libraryOpen} data-inspector={inspectorOpen} data-mobile-pane={mobilePane}
      style={{ '--ef-library-width': librarySize + 'px', '--ef-inspector-width': inspectorSize + 'px' } as CSSProperties}>
      <section id="ef-studio-library" className="ef-studio-panel ef-studio-library" aria-labelledby="ef-studio-components" hidden={!libraryOpen}>
        <fieldset className="ef-studio-fields" disabled={busy}>
          <h2 id="ef-studio-components">Components</h2>
          <div className="tc-profile-studio-actions">
            <Button type="button" disabled={draft.widgets.length >= 8} onClick={() => add('text')}>Add text</Button>
            <Button type="button" disabled={draft.widgets.length >= 8} onClick={() => add('link')}>Add link</Button>
          </div>
          <h3>Layers <span>{draft.widgets.length}/8</span></h3>
          {!draft.widgets.length ? <p className="tp-meta">Add a component to start.</p> : null}
          <ol className="ef-studio-layers">
            {draft.widgets.map((widget, index) => <li key={widget.id}
              onDragOver={event => { if (!busy && dragged) event.preventDefault(); }}
              onDrop={event => { if (busy || !dragged) return; event.preventDefault(); move(draft.widgets.findIndex(w => w.id === dragged), index); setDragged(null); }}>
              <button type="button" className="ef-studio-layer" aria-pressed={selected?.id === widget.id}
                draggable={!busy} onClick={() => inspect(widget.id)}
                onDragStart={event => { setDragged(widget.id); event.dataTransfer.setData('text/plain', ''); event.dataTransfer.effectAllowed = 'move'; }}
                onDragEnd={() => setDragged(null)}>
                <span>{index + 1}</span><strong>{widget.title || (widget.kind === 'text' ? 'Untitled text' : 'Untitled link')}</strong>
              </button>
              <div className="ef-studio-layer-actions">
                <Button tone="quiet" type="button" aria-label={'Move widget ' + (index + 1) + ' up'} disabled={index === 0} onClick={() => move(index, index - 1)}>↑</Button>
                <Button tone="quiet" type="button" aria-label={'Move widget ' + (index + 1) + ' down'} disabled={index === draft.widgets.length - 1} onClick={() => move(index, index + 1)}>↓</Button>
              </div>
            </li>)}
          </ol>
          <label className="tp-field ef-studio-resize">Components width
            <input type="range" min={180} max={280} step={5} value={librarySize} onChange={event => setLibrarySize(event.currentTarget.valueAsNumber)} />
          </label>
        </fieldset>
      </section>
      <section id="ef-studio-canvas" className="ef-studio-panel ef-studio-canvas" aria-labelledby="ef-studio-canvas-title">
        <header className="ef-studio-canvas-head">
          <h2 id="ef-studio-canvas-title">Canvas</h2>
          <label className="tp-field">Preview as
            <select className="ui-input" value={previewAs} onChange={event => setPreviewAs(event.currentTarget.value as typeof previewAs)}>
              <option value="visitor">Visitor</option><option value="friend">Friend</option><option value="owner">Owner</option>
            </select>
          </label>
          <label className="ef-studio-preview-phone"><input type="checkbox" checked={narrow} onChange={event => setNarrow(event.currentTarget.checked)} /> Phone-width preview</label>
        </header>
        <div className="ef-studio-preview" data-narrow={narrow || undefined}>
          <PersonalSpaceView space={visible} owner={previewAs === 'owner'} preview />
        </div>
      </section>
      <section id="ef-studio-inspector" className="ef-studio-panel ef-studio-inspector" aria-labelledby="ef-studio-properties" hidden={!inspectorOpen}>
        <fieldset className="ef-studio-fields" disabled={busy}>
          <h2 id="ef-studio-properties">Properties</h2>
          <label className="tp-field">Layout
            <select className="ui-input" value={draft.layout} onChange={event => update({ ...draft, layout: event.currentTarget.value as PersonalSpace['layout'] })}>
              <option value="stack">Stack</option><option value="grid">Grid</option>
            </select>
          </label>
          <label className="tp-field">Surface
            <select className="ui-input" value={draft.palette} onChange={event => update({ ...draft, palette: event.currentTarget.value as PersonalSpace['palette'] })}>
              <option value="obsidian">Obsidian</option><option value="cinder">Cinder</option><option value="mist">Mist</option>
            </select>
          </label>
          {selected ? <div className="ef-studio-widget-properties">
            <h3>{selected.kind === 'text' ? 'Text widget' : 'Link widget'}</h3>
            <label className="tp-field">Title <input ref={titleField} className="ui-input" maxLength={64} value={selected.title} onChange={event => changeWidget(selected.id, { title: event.currentTarget.value })} /></label>
            <label className="tp-field">{selected.kind === 'text' ? 'Text' : 'URL'}
              {selected.kind === 'text'
                ? <textarea className="ui-input" maxLength={600} rows={3} value={selected.content} onChange={event => changeWidget(selected.id, { content: event.currentTarget.value })} />
                : <input className="ui-input" type="url" maxLength={500} placeholder="https://" value={selected.content} onChange={event => changeWidget(selected.id, { content: event.currentTarget.value })} />}
            </label>
            <label className="tp-field">Visibility
              <select className="ui-input" value={selected.audience ?? 'private'} onChange={event => changeWidget(selected.id, { audience: event.currentTarget.value as SpaceAudience })}>
                {Object.entries(audiences).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <Button type="button" tone="quiet" onClick={() => update({ ...draft, widgets: draft.widgets.filter(w => w.id !== selected.id) })}>Remove selected widget</Button>
          </div> : null}
          <label className="tp-field ef-studio-resize">Properties width
            <input type="range" min={245} max={400} step={5} value={inspectorSize} onChange={event => setInspectorSize(event.currentTarget.valueAsNumber)} />
          </label>
        </fieldset>
      </section>
    </div>
  </div>;
}
