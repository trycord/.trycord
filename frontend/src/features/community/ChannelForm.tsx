import { useState, type FormEvent } from 'react';
import type { ChannelRow } from '../../platform/api';
import type { CategoryRow, ChannelEdit } from '../../platform/pagesApi';
import { Button, Notice } from '../../ui/primitives';

const channelTypes = [
  ['text', 'Text'], ['voice', 'Voice'], ['forum', 'Forum'], ['stage', 'Stage'],
] as const;

export function ChannelForm({ entry, categories, submit, cancel, initialCategory }: {
  entry: ChannelRow | null; categories: CategoryRow[]; initialCategory?: string;
  submit: (entry: ChannelEdit) => Promise<void>; cancel: () => void;
}) {
  const [name, setName] = useState(entry?.name || '');
  const [topic, setTopic] = useState(entry?.topic || '');
  const [kind, setKind] = useState(entry?.type || 'text');
  const [category, setCategory] = useState(entry?.category_id || initialCategory || '');
  const [slow, setSlow] = useState(String(entry?.slow_mode ?? 0));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try { await submit({ name: name.trim(), topic: topic.trim(), categoryId: category || null, type: kind === entry?.type && !channelTypes.some(([id]) => id === kind) ? undefined : kind, slowMode: Number(slow) }); }
    catch (error) { setProblem(error instanceof Error ? error.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  }
  return <form className="tp-stack" onSubmit={(event) => void save(event)}>
    <div className="tp-form-row">
      <label className="tp-field">Channel name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
        required maxLength={70} /></label>
      <label className="tp-field">Channel type<select className="ui-input" value={kind} onChange={(event) => setKind(event.currentTarget.value)}>
        {!channelTypes.some(([id]) => id === kind) ? <option value={kind}>{kind}</option> : null}
        {channelTypes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
    </div>
    <label className="tp-field">Topic<textarea className="ui-input" rows={3} value={topic}
      onChange={(event) => setTopic(event.currentTarget.value)} maxLength={200} /></label>
    <label className="tp-field">Category<select className="ui-input" value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
      <option value="">No category</option>
      {categories.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <label className="tp-field">Slow mode (seconds, 0 to turn off)
      <input className="ui-input" type="number" step={1} min={0} max={3600} required value={slow}
        onChange={(event) => setSlow(event.currentTarget.value)} />
    </label>
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
    <div className="tp-actions"><Button tone="quiet" onClick={cancel} disabled={busy}>Cancel</Button>
      <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Create channel'}</Button></div>
  </form>;
}

