import { useState, type FormEvent } from 'react';
import { request } from '../platform/api';
import { pageSourceFormat } from '../platform/legacy';
import { Button, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { LoadState, readable, useRead } from './PageDirectory';

type Blocks = ReturnType<typeof pageSourceFormat.decode>['blocks'];
type LibraryEntry = { id: string; name: string; body: Blocks; scope: 'PERSONAL' | 'SHARED'; mine: boolean };
type LibraryAction = { kind: 'save'; block: Blocks[number] } | { kind: 'rename' | 'delete'; entry: LibraryEntry };
const path = '/api/admin/pages/blocks';
const templates = [
  ['Heading', {type:'heading', level:2, text:'Heading'}],
  ['Description', {type:'lead', text:'Page description'}],
  ['Paragraph', {type:'paragraph', text:'Paragraph text'}],
  ['List', {type:'list', ordered:false, items:['First item']}],
  ['Note', {type:'note', kind:'info', text:'Note text'}],
  ['Link', {type:'link', text:'Link text', href:'/docs'}],
  ['Image', {type:'image', src:'/favicon.ico', alt:'Image description'}],
  ['Quotation', {type:'quote', text:'Quote text'}],
  ['Code', {type:'code', language:'text', text:'Code sample'}],
  ['Table', {type:'table', headers:['Label','Value'], rows:[['Example','Value']]}],
  ['Rule', {type:'rule'}],
] as const;

export function AdminPageBlocks({ source, disabled, update }: { source:string; disabled:boolean; update:(source:string)=>void }) {
  const [mode, setMode] = useState<'blocks' | 'library' | null>(null);
  const [template, setTemplate] = useState('0');
  const [selected, setSelected] = useState<{ index:number; value:string } | null>(null);
  const [action, setAction] = useState<LibraryAction | null>(null);
  const parsed = pageSourceFormat.decode(source);
  const append = (text: string) => update([source.trimEnd(), text].filter(Boolean).join('\n\n'));
  function updateBlocks(blocks: Blocks) { update(pageSourceFormat.encode(blocks)); setSelected(null); }
  function move(index: number, step: number) {
    const current = parsed.blocks.slice(), [block] = current.splice(index, 1);
    if (!block) return;
    current.splice(index + step, 0, block);
    updateBlocks(current);
  }
  const picked = selected ? pageSourceFormat.decode(selected.value) : null;
  return <section className="tap-workflow">
    <div className="tap-actions">
      <Button tone="quiet" disabled={disabled} aria-expanded={mode === 'blocks'} onClick={() => setMode(mode === 'blocks' ? null : 'blocks')}>Edit blocks</Button>
      <Button tone="quiet" disabled={disabled} aria-expanded={mode === 'library'} onClick={() => setMode(mode === 'library' ? null : 'library')}>Reusable blocks</Button>
    </div>
    {mode === 'blocks' ? <div className="aow-sheet aow-content">
      <div className="tap-actions"><label className="ui-field">Block type<select className="ui-input" value={template} onChange={event => setTemplate(event.currentTarget.value)}>
        {templates.map(([name], index) => <option key={name} value={index}>{name}</option>)}
      </select></label><Button tone="quiet" disabled={disabled || !!parsed.errors.length} onClick={() => {
        const chosen = templates[Number(template)];
        if (chosen) append(pageSourceFormat.encode([chosen[1] as unknown as Blocks[number]]));
      }}>Add block</Button></div>
      {parsed.errors.length ? <Notice>Fix the source errors to rearrange blocks.</Notice> : <ol className="tap-list">
        {parsed.blocks.map((block, index) => <li className="tap-revision" key={index}>
          <div className="tap-bar"><strong>{index + 1}. {block.type}</strong>
            <div className="tap-actions">
              <Button tone="quiet" disabled={disabled} aria-label={'Edit block ' + (index + 1)} onClick={() => setSelected({ index, value: pageSourceFormat.encode([block]) })}>Edit</Button>
              <Button tone="quiet" disabled={disabled || index === 0} aria-label={'Move block ' + (index + 1) + ' up'} onClick={() => move(index, -1)}>Up</Button>
              <Button tone="quiet" disabled={disabled || index === parsed.blocks.length - 1} aria-label={'Move block ' + (index + 1) + ' down'} onClick={() => move(index, 1)}>Down</Button>
              <Button tone="quiet" disabled={disabled} aria-label={'Save block ' + (index + 1) + ' as reusable'} onClick={() => {setMode('library'); setAction({kind:'save',block});}}>Reuse</Button>
              <Button tone="quiet" disabled={disabled} aria-label={'Remove block ' + (index + 1)} onClick={() => updateBlocks(parsed.blocks.filter((_, n) => n !== index))}>Remove</Button>
            </div>
          </div>
        </li>)}
      </ol>}
    </div> : null}
    {mode === 'library' ? <Library disabled={disabled} insert={row => append(pageSourceFormat.encode(row.body))} action={action} setAction={setAction} /> : null}
    {selected && picked ? <Dialog open title={'Edit block ' + (selected.index + 1)} onClose={() => setSelected(null)} actions={<>
      <Button tone="quiet" onClick={() => setSelected(null)}>Cancel</Button>
      <Button disabled={disabled || picked.errors.length > 0 || picked.blocks.length !== 1} onClick={() => {
        updateBlocks(parsed.blocks.map((block, index) => index === selected.index ? picked.blocks[0]! : block));
      }}>Apply block edits</Button>
    </>}>
      <label className="ui-field">Block source<textarea className="ui-input" rows={6} value={selected.value}
        onChange={event => setSelected({ ...selected, value:event.currentTarget.value })} /></label>
      {picked.errors.length || picked.blocks.length !== 1 ? <p className="tap-help">Enter one valid block.</p> : null}
    </Dialog> : null}
  </section>;
}

function Library({ disabled, insert, action, setAction }: {disabled:boolean; insert:(entry:LibraryEntry)=>void;
  action:LibraryAction | null; setAction:(action:LibraryAction | null)=>void}) {
  const rows = useRead(signal => request<LibraryEntry[]>('GET', path, { signal }), []);
  const [notice, setNotice] = useState('');
  return <div className="aow-sheet aow-content">
    <div className="tap-bar"><h3>Reusable block library</h3><Button tone="quiet" onClick={rows.retry}>Refresh library</Button></div>
    <p className="tap-help">Inserting a block copies its content into the draft. Library edits never change a published page.</p>
    <LoadState {...rows} empty={rows.data?.length === 0 ? 'No reusable blocks.' : undefined} />
    {notice ? <Notice tone="good">{notice}</Notice> : null}
    {rows.data?.length ? <ul className="tap-list">{rows.data.map(row => <li key={row.id} className="tap-revision tap-bar">
      <span><strong>{row.name}</strong><small>{row.scope === 'PERSONAL' ? 'Personal' : 'Shared'}</small></span>
      <div className="tap-actions"><Button tone="quiet" disabled={disabled} onClick={() => insert(row)}>Insert</Button>
        {row.mine ? <><Button tone="quiet" disabled={disabled} onClick={() => setAction({kind:'rename',entry:row})}>Rename</Button>
          <Button tone="quiet" disabled={disabled} onClick={() => setAction({kind:'delete',entry:row})}>Delete</Button></> : null}
      </div>
    </li>)}</ul> : null}
    {action ? <LibraryDialog action={action} close={() => setAction(null)} done={text => {
      setNotice(text); setAction(null); rows.retry();
    }} /> : null}
  </div>;
}

function LibraryDialog({ action, close, done }: {action:LibraryAction; close:()=>void; done:(text:string)=>void}) {
  const [name, setName] = useState(action.kind === 'save' ? '' : action.entry.name);
  const [scope, setScope] = useState('SHARED');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setFailure('');
    try {
      if (action.kind === 'save') {
        await request('POST', path, {body:{name:name.trim(),body:[action.block],scope}}); done('Saved to the reusable block library.');
      } else {
        const endpoint = path + '/' + encodeURIComponent(action.entry.id);
        if (action.kind === 'rename') { await request('PUT', endpoint, {body:{name:name.trim()}}); done('Reusable block renamed.'); }
        else { await request('DELETE', endpoint); done('Reusable block removed from the library.'); }
      }
    } catch (error) { setFailure(readable(error)); }
    finally { setBusy(false); }
  }
  return <Dialog open onClose={() => { if (!busy) close(); }}
    title={action.kind === 'save' ? 'Save reusable block' : action.kind === 'rename' ? 'Rename reusable block' : 'Delete ' + action.entry.name + '?'}
    description={action.kind === 'delete' ? 'Existing pages keep their copies.' : undefined}>
    <form className="tap-workflow" onSubmit={submit}>
      {action.kind !== 'delete' ? <label className="ui-field">Block name<input className="ui-input" maxLength={128} required value={name} onChange={event => setName(event.currentTarget.value)} disabled={busy}/></label> : null}
      {action.kind === 'save' ? <label className="ui-field">Library visibility<select className="ui-input" value={scope} onChange={event => setScope(event.currentTarget.value)}>
        <option value="SHARED">Shared with administrators</option><option value="PERSONAL">Only me</option>
      </select></label> : null}
      {failure ? <Notice tone="bad">{failure}</Notice> : null}
      <div className="tap-actions"><Button tone="quiet" type="button" disabled={busy} onClick={close}>Cancel</Button>
        <Button type="submit" tone={action.kind === 'delete' ? 'danger' : 'primary'} disabled={busy}>{action.kind === 'delete' ? 'Confirm delete' : 'Save block'}</Button></div>
    </form>
  </Dialog>;
}
