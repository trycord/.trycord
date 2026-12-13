import { useCallback, useEffect, useState } from 'react';
import { Api, type DmDetail, type DmGroupPerson } from '../../platform/api';
import { mediaUrl } from '../../platform/legacy';
import { Dialog } from '../../ui/overlays';
import { Button, Card, Notice } from '../../ui/primitives';
import { notifyInboxChanged } from './changeSignal';

const personName = (person: DmGroupPerson) => person.displayName || person.username || 'Someone';
type Choice = { title: string; detail: string; label: string; execute: () => Promise<unknown>; leaving?: boolean };

export function GroupSettings({ dm, viewerId, onChanged, onClose, onLeft }: {
  dm: DmDetail; viewerId?: string; onChanged: (detail: DmDetail) => void; onClose: () => void; onLeft: () => void;
}) {
  const people = dm.people || dm.members || [];
  const perms = dm.permissions || {};
  const canReduce = people.length > 2;
  const name = dm.name || 'Group conversation';
  const [draft, setDraft] = useState(name);
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<Choice | null>(null);

  useEffect(() => { setDraft(name); }, [name]);
  useEffect(() => {
    let live = true;
    setPicture(null);
    if (dm.avatarUrl) void mediaUrl(dm.avatarUrl).then(value => {
      if (live) setPicture(value);
    }).catch(() => {});
    return () => { live = false; };
  }, [dm.avatarUrl]);

  const dismiss = useCallback(() => {
    if (busy) return;
    if (confirm) setConfirm(null);
    else onClose();
  }, [busy, confirm, onClose]);

  async function act(work: () => Promise<unknown>, success: string, leaving = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    let saved = false;
    try {
      await work();
      saved = true;
      notifyInboxChanged();
      if (leaving) { onLeft(); return; }
      setConfirm(null);
      const refreshed = await Api.dm(dm.id);
      onChanged(refreshed);
      setStatus(success);
    } catch (failure) {
      setError(saved ? 'Change saved, but the latest group details could not be loaded. Reopen this panel to refresh.'
        : failure instanceof Error ? failure.message : 'The group could not be updated.');
    } finally { setBusy(false); }
  }

  return <Dialog open wide title="Group settings" onClose={dismiss}>
    <div className="tb-stack">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {status ? <p className="tb-muted" role="status">{status}</p> : null}
      {confirm ? <Card title={confirm.title}>
        <p>{confirm.detail}</p>
        <div className="tb-form-actions">
          <Button tone="quiet" disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button>
          <Button tone="danger" disabled={busy}
            onClick={() => void act(confirm.execute, 'Group updated.', confirm.leaving)}>{busy ? 'Saving…' : confirm.label}</Button>
        </div>
      </Card> : <>
        <Card title="Name and picture">
          <div className="tb-stack">
            <div className="tb-inline">
              {picture ? <img className="tb-msg-avatar" width={34} height={34} src={picture} alt="" onError={() => setPicture(null)} /> : null}
              <strong>{name}</strong>
            </div>
            {perms.canRename ? <form className="tb-stack" onSubmit={event => {
              event.preventDefault();
              if (draft.trim() && draft.trim() !== name) void act(() => Api.renameDmGroup(dm.id, draft.trim()), 'Group renamed.');
            }}>
              <label className="ui-field">Group name
                <input className="ui-input" value={draft} maxLength={120} disabled={busy} onChange={event => setDraft(event.currentTarget.value)} />
              </label>
              <Button type="submit" disabled={busy || !draft.trim() || draft.trim() === name}>Save name</Button>
            </form> : null}
            {perms.canChangeAvatar ? <>
              <label className="ui-field">{dm.avatarUrl ? 'Replace group picture' : 'Add group picture'}
                <input className="ui-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={busy}
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void act(() => Api.uploadDmGroupAvatar(dm.id, file), 'Group picture changed.');
                  }} />
              </label>
              {dm.avatarUrl ? <Button tone="quiet" disabled={busy}
                onClick={() => void act(() => Api.removeDmGroupAvatar(dm.id), 'Group picture removed.')}>Remove group picture</Button> : null}
            </> : null}
          </div>
        </Card>
        <Card title="Members">
          <ul className="tb-list">
            {people.map(person => {
              const self = person.id === viewerId;
              const managed = !self && person.role !== 'owner';
              const name = personName(person);
              return <li key={person.id} className="tb-list-row tb-group-member-row">
                <span className="tb-list-main"><span className="tb-list-title">{name}{self ? ' (you)' : ''}</span>
                  <span className="tb-list-sub">{person.role || 'member'}</span></span>
                {managed ? <span className="tb-group-member-actions">
                  {perms.canPromoteMembers ? <Button tone="quiet" disabled={busy} onClick={() => void act(
                    () => Api.setDmGroupRole(dm.id, person.id, person.role === 'admin' ? 'member' : 'admin'), 'Group role changed.',
                  )}>{person.role === 'admin' ? 'Make member' : 'Make admin'}</Button> : null}
                  {perms.canTransferOwnership ? <Button tone="quiet" disabled={busy} onClick={() => setConfirm({
                    title: 'Transfer ownership to ' + name + '?', detail: 'They will own the group. You will remain an admin.',
                    label: 'Transfer ownership', execute: () => Api.transferDmGroup(dm.id, person.id),
                  })}>Make owner</Button> : null}
                  {canReduce && perms.canRemoveMembers && (person.role !== 'admin' || dm.myRole === 'owner') ?
                    <Button tone="danger" disabled={busy} onClick={() => setConfirm({
                      title: 'Remove ' + name + '?', detail: 'They will lose access to this conversation.',
                      label: 'Remove member', execute: () => Api.removeDmGroupMember(dm.id, person.id),
                    })}>Remove</Button> : null}
                </span> : null}
              </li>;
            })}
          </ul>
        </Card>
        <Card title="Leaving this group">
          {perms.canLeave && canReduce ? <Button tone="danger" disabled={busy} onClick={() => setConfirm({
            title: 'Leave this group?', detail: 'You will stop receiving messages from this group.',
            label: 'Leave group', execute: () => Api.leaveDmGroup(dm.id), leaving: true,
          })}>Leave group</Button> : <p className="tb-muted">{!canReduce
            ? 'A group needs at least two people. Add another member before someone can leave.'
            : 'The owner must transfer ownership before leaving.'}</p>}
        </Card>
      </>}
    </div>
  </Dialog>;
}
