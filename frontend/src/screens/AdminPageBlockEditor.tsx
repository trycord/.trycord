import { useEffect, useState } from 'react';
import { request } from '../platform/api';
import { readable } from './PageDirectory';
import { pageSourceFormat } from '../platform/legacy';
import { Button, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';

type Block = ReturnType<typeof pageSourceFormat.decode>['blocks'][number];
type Fields = {
  type: string; text?: string; level?: number; kind?: string; href?: string;
  src?: string; alt?: string; width?: number; attribution?: string; language?: string;
  html?: string; css?: string; height?: number;
  ordered?: boolean; items?: string[]; headers?: string[]; rows?: string[][]; caption?: string;
};

function validImageSource(input: string) {
  const value = input.trim();
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return true;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function AdminPageBlockEditor({ block, number, onApply, close, route }: {
  block: Block; number: number; route?: string; onApply: (block: Block) => void; close: () => void;
}) {
  const [form, set] = useState<Fields>(block as Fields);
  const [advanced, setAdvanced] = useState(false);
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState<{ key:string; doc?:string; error?:string } | null>(null);
  const [mobile, setMobile] = useState(false);
  const candidate = advanced ? pageSourceFormat.decode(source).blocks[0] : form;
  const custom = candidate?.type === 'custom-html';
  const htmlKey = custom ? JSON.stringify(candidate) : '';
  useEffect(() => {
    if (!htmlKey || !route) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await request<{html:string}>('PUT', '/api/admin/pages/' + encodeURIComponent(route), {
          signal: controller.signal, body:{preview:true, body:[JSON.parse(htmlKey)]},
        });
        // Never attach API markup to the privileged editor document.
        const doc = new DOMParser().parseFromString(response.html, 'text/html');
        const frames = doc.querySelectorAll('iframe.page-custom-html');
        const src = frames.length === 1 ? frames[0]?.getAttribute('srcdoc') : null;
        if (!src) throw new Error('Backend does not support Custom HTML previews yet.');
        if (!controller.signal.aborted) setRendered({key:htmlKey, doc:src});
      } catch (e) {
        if (!controller.signal.aborted) setRendered({key:htmlKey,error:readable(e)});
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [htmlKey, route]);
  const update = (patch: Partial<Fields>) => { set(previous => ({ ...previous, ...patch })); setError(''); };
  const encoded = () => pageSourceFormat.encode([form as Block]);
  const input = (label: string, key: 'text'|'href'|'src'|'alt'|'attribution'|'language'|'caption', maxLength: number, multiline = false) => (
    <label className="ui-field">{label}{multiline
      ? <textarea className="ui-input" value={form[key] || ''} maxLength={maxLength} rows={key === 'text' && form.type === 'code' ? 8 : 3}
          spellCheck={form.type !== 'code'} onChange={event => update({[key]:event.currentTarget.value})} />
      : <input className="ui-input" value={form[key] || ''} maxLength={maxLength} onChange={event => update({[key]:event.currentTarget.value})}/>}</label>
  );
  function useFields() {
    const parsed = pageSourceFormat.decode(source);
    if (parsed.errors.length || parsed.blocks.length !== 1) { setError('Enter exactly one valid block to return to fields.'); return; }
    set(parsed.blocks[0] as Fields); setError(''); setAdvanced(false);
  }
  function apply() {
    if (custom && route && (rendered?.key !== htmlKey || !rendered.doc)) {
      setError('Wait for a valid server-rendered preview before applying the HTML block.'); return;
    }
    if (!advanced && form.type === 'image' && (!validImageSource(form.src || '') || !form.alt?.trim()
      || (form.width !== undefined && (!Number.isInteger(form.width) || form.width < 1 || form.width > 2400)))) {
      setError('Enter an HTTP(S) or local image path, alt text, and an optional width from 1 to 2400 pixels.'); return;
    }
    if (!advanced && form.type === 'list' && (!form.items?.length || form.items.some(value => !value.trim()))) {
      setError('A list needs at least one item, and items cannot be empty.'); return;
    }
    if (!advanced && form.type === 'table' && (!form.headers?.length || form.headers.some(heading => !heading.trim()) || !form.rows?.length)) {
      setError('Give every column a heading and add at least one row.'); return;
    }
    const parsed = pageSourceFormat.decode(advanced ? source : encoded());
    if (parsed.errors.length || parsed.blocks.length !== 1 || (!advanced && parsed.blocks[0]?.type !== form.type)) {
      setError('Enter one valid block. Check its fields or source and try again.'); return;
    }
    onApply(parsed.blocks[0]!);
  }
  const headers = form.headers || [];
  const rows = form.rows || [];
  const items = form.items || [];
  return <Dialog open title={custom ? 'Edit Custom HTML block ' + number : 'Edit block ' + number} onClose={close} actions={<>
    <Button tone="quiet" onClick={close}>Cancel</Button>
    <Button onClick={apply} disabled={custom && !!route && (rendered?.key !== htmlKey || !rendered.doc)}>Apply block edits</Button>
  </>}>
    <div className="tap-workflow">
      <div><Button tone="quiet" onClick={() => {
        if (advanced) useFields();
        else { setSource(encoded()); setError(''); setAdvanced(true); }
      }}>{advanced ? 'Use structured fields' : 'Edit block source'}</Button></div>
      {advanced ? <label className="ui-field">Block source<textarea className="ui-input" rows={8} value={source}
        onChange={event => { setSource(event.currentTarget.value); setError(''); }} /></label> : <>
        {form.type === 'heading' ? <>
          <label className="ui-field">Heading level<select className="ui-input" value={form.level ?? 2} onChange={event => update({level:Number(event.currentTarget.value)})}>
            <option value="1">Main heading</option><option value="2">Heading</option><option value="3">Subheading</option>
          </select></label>
          {input('Heading text','text',200)}
        </> : null}
        {form.type === 'lead' ? input('Description','text',600,true) : null}
        {form.type === 'paragraph' ? input('Paragraph text','text',8000,true) : null}
        {form.type === 'note' ? <>
          <label className="ui-field">Note kind<select className="ui-input" value={form.kind || 'info'} onChange={event => update({kind:event.currentTarget.value})}>
            <option value="info">Note</option><option value="warn">Warning</option></select></label>
          {input('Note text','text',8000,true)}
        </> : null}
        {form.type === 'link' ? <>{input('Link text','text',200)}{input('Link target','href',1000)}</> : null}
        {form.type === 'quote' ? <>{input('Quotation text','text',4000,true)}{input('Quotation attribution','attribution',200)}</> : null}
        {form.type === 'custom-html' ? <>
          <label className="ui-field">HTML source<textarea className="ui-input" rows={10} spellCheck={false} maxLength={24000} value={form.html || ''} onChange={event => update({html:event.currentTarget.value})}/></label>
          <label className="ui-field">Scoped CSS<textarea className="ui-input" rows={7} spellCheck={false} maxLength={12000} value={form.css || ''} onChange={event => update({css:event.currentTarget.value})}/></label>
          <label className="ui-field">Frame height (px)<input className="ui-input" type="number" min={160} max={1600} value={form.height ?? 480} onChange={event => update({height:Number(event.currentTarget.value)})}/></label>
          <p className="tap-help">Use passive HTML, CSS grids and flexbox, media queries, native details/summary and theme variables such as var(--tc-brand), var(--tc-surface), and var(--tc-text). No scripts, forms, external CSS or network resources. Longer content scrolls inside its isolated block.</p>
          {route === 'support' ? <div className="tap-actions">
            <Button tone="quiet" onClick={() => update({html:(form.html || '') + '\n<p><a href="/app/support/tickets#support-ticket-new">Open support tickets</a></p>'})}>Insert ticket link</Button>
            <Button tone="quiet" onClick={() => update({html:(form.html || '') + '\n<p><a href="/app/support/tickets#support-appeal-new">Submit a moderation appeal</a></p>'})}>Insert appeal link</Button>
          </div> : null}
        </> : null}
        {form.type === 'code' ? <>{input('Code text','text',20000,true)}{input('Code language','language',32)}</> : null}
        {form.type === 'rule' ? <p className="tap-help">A divider between sections. There’s no text to change.</p> : null}
        {form.type === 'image' ? <>
          {input('Image source','src',1000)}
          {input('Image alt text','alt',300)}
          <label className="ui-field">Image width in pixels (optional)<input className="ui-input" type="number" min={1} max={2400}
            value={form.width ?? ''} onChange={event => update({width:event.currentTarget.value === '' ? undefined : Number(event.currentTarget.value)})}/></label>
          <p className="tap-help">Use an absolute HTTP(S) URL or a path starting with one slash. Alt text is required.</p>
        </> : null}
        {form.type === 'list' ? <>
          <label className="ui-field">List style<select className="ui-input" value={form.ordered ? 'numbered' : 'bullets'}
            onChange={event => update({ordered:event.currentTarget.value === 'numbered'})}>
            <option value="bullets">Bulleted</option><option value="numbered">Numbered</option>
          </select></label>
          <ol className="tap-field-rows">{items.map((value, index) => <li key={index}>
            <label className="ui-field">List item {index + 1}<input className="ui-input" value={value} maxLength={500}
              onChange={event => update({items:items.map((item, n) => n === index ? event.currentTarget.value : item)})}/></label>
            <Button tone="quiet" aria-label={'Remove list item ' + (index + 1)} disabled={items.length < 2}
              onClick={() => update({items:items.filter((_, n) => n !== index)})}>Remove</Button>
          </li>)}</ol>
          <div><Button tone="quiet" disabled={items.length >= 60} onClick={() => update({items:[...items,'']})}>Add item</Button></div>
        </> : null}
        {form.type === 'table' ? <>
          {input('Table caption','caption',200)}
          <div className="tap-table-scroll" tabIndex={0} role="region" aria-label="Editable table; scroll horizontally for more columns">
            <table className="tap-edit-table">
              <thead><tr>{headers.map((value, col) => <th scope="col" key={col}>
                <label className="ui-field">Column {col + 1} heading<input className="ui-input" value={value} maxLength={500}
                  onChange={event => update({headers:headers.map((heading, n) => n === col ? event.currentTarget.value : heading)})}/></label>
                <Button tone="quiet" disabled={headers.length < 2} aria-label={'Remove column ' + (col + 1)} onClick={() => update({
                  headers:headers.filter((_, n) => n !== col), rows:rows.map(row => row.filter((_, n) => n !== col)),
                })}>Remove</Button>
              </th>)}<th scope="col">Row actions</th></tr></thead>
              <tbody>{rows.map((row, i) => <tr key={i}>
                {headers.map((_, col) => <td key={col}><input className="ui-input" value={row[col] || ''} maxLength={500}
                  aria-label={'Row ' + (i + 1) + ', column ' + (col + 1)}
                  onChange={event => update({rows:rows.map((cells, n) => n === i ? cells.map((cell, j) => j === col ? event.currentTarget.value : cell) : cells)})}/></td>)}
                <td><Button tone="quiet" disabled={rows.length < 2} aria-label={'Remove row ' + (i + 1)}
                  onClick={() => update({rows:rows.filter((_, n) => n !== i)})}>Remove</Button></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="tap-actions">
            <Button tone="quiet" disabled={headers.length >= 12} onClick={() => update({headers:[...headers,''],rows:rows.map(row => [...row,''])})}>Add column</Button>
            <Button tone="quiet" disabled={rows.length >= 200} onClick={() => update({rows:[...rows,headers.map(() => '')]})}>Add row</Button>
          </div>
        </> : null}
      </>}
      {custom && route ? <section className="tap-workflow" aria-label="Custom HTML live preview">
        <div className="tap-actions"><strong>Live rendered preview</strong><Button tone="quiet" onClick={() => setMobile(!mobile)}>{mobile ? 'Desktop width' : 'Mobile width'}</Button></div>
        {rendered?.key === htmlKey && rendered.error ? <Notice tone="bad">{rendered.error}</Notice>
          : rendered?.key === htmlKey && rendered.doc ? <iframe title="Custom HTML live preview" sandbox="" referrerPolicy="no-referrer" srcDoc={rendered.doc}
            style={{width:mobile ? 'min(100%, 390px)' : '100%',height:Math.min(650, Number(candidate?.height) || 480),border:'1px solid var(--color-border)',borderRadius:8}}/>
          : <p role="status">Validating and rendering on the server…</p>}
      </section> : null}
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </div>
  </Dialog>;
}
