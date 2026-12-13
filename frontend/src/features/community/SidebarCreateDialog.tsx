import { useState, type FormEvent } from 'react';
import { PagesApi, type CategoryRow } from '../../platform/pagesApi';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { ChannelForm } from './ChannelForm';

export type SidebarCreation = { kind: 'channel'; category?: CategoryRow } | { kind: 'category' };

export function SidebarCreateDialog({ request, categories, serverId, close, saved }: {
  request: SidebarCreation; categories: CategoryRow[]; serverId: string;
  close: () => void; saved: (categoryId?: string) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cancel = () => { if (!busy) close(); };
  async function categorySubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await PagesApi.createCategory(serverId, name.trim());
      saved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create category.');
    } finally { setBusy(false); }
  }
  return <Dialog open title={request.kind === 'channel' ? 'Create channel' : 'Create category'} onClose={cancel}>
    {request.kind === 'channel' ? <ChannelForm entry={null} categories={categories}
      initialCategory={request.category?.id} cancel={cancel} submit={async (entry) => {
        setBusy(true);
        try {
          await PagesApi.saveChannel(serverId, null, entry);
          saved(entry.categoryId || undefined);
        } finally { setBusy(false); }
      }} /> : <form className="tb-stack" onSubmit={(event) => void categorySubmit(event)}>
      <label className="tp-field">Category name
        <input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
          maxLength={50} required disabled={busy} />
      </label>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tp-actions">
        <Button tone="quiet" disabled={busy} onClick={cancel}>Cancel</Button>
        <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Create category'}</Button>
      </div>
    </form>}
  </Dialog>;
}
