import { useCallback, useState } from 'react';
import { CommunityAdminApi, type OverrideEffect } from '../../platform/communityAdminApi';
import { Button, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { LoadState, readable, useRead } from '../../screens/PageDirectory';
import { permissionName } from './RoleEditor';

type EditorProps = {
  server: string; kind: 'channels' | 'categories'; item: { id: string; name: string };
};

export function OverrideEditor({ close, ...props }: EditorProps & { close: () => void }) {
  const [busy, setBusy] = useState(false);
  const closeDialog = useCallback(() => { if (!busy) close(); }, [busy, close]);
  return <Dialog open title={'Permission overrides: ' + props.item.name} onClose={closeDialog}>
    <OverrideFields {...props} busy={busy} setBusy={setBusy} />
  </Dialog>;
}

export function OverrideFields({ server, kind, item, busy, setBusy }: EditorProps & {
  busy: boolean; setBusy: (busy: boolean) => void;
}) {
  const result = useRead((signal) => CommunityAdminApi.overrides(server, kind, item.id, signal), [server, kind, item.id]);
  const [selected, setSelected] = useState('');
  const [change, setChange] = useState<OverrideEffect | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const permission = selected || result.data?.all[0] || '';
  const effect = result.data?.overrides[permission] || 'inherit';
  async function save() {
    if (!permission || !change || change === effect || busy) return;
    setBusy(true); setFeedback(null);
    try {
      await CommunityAdminApi.setOverride(server, kind, item.id, permission, change);
      setFeedback({ ok: true, message: 'Permission override saved.' });
      setChange(null); result.retry();
    } catch (error) { setFeedback({ ok: false, message: readable(error) }); }
    finally { setBusy(false); }
  }
  return <div className="tp-stack">
      <p className="tp-description">{kind === 'categories'
        ? 'A category override applies to channels in this category unless a channel overrides it.'
        : 'A channel override takes precedence over its category. Inherit uses the category or community roles.'}</p>
      <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
      {result.data ? <>
        <label className="tp-field">Permission<select className="ui-input" value={permission} disabled={busy}
          onChange={(event) => { setSelected(event.currentTarget.value); setChange(null); setFeedback(null); }}>
          {result.data.all.map(item => <option key={item} value={item}>{permissionName(item)}</option>)}
        </select></label>
        {permission === 'MENTION_EVERYONE' ? <p className="tp-description">
          Only members whose role grants Mention @everyone can use it. Allow restores the role grant if the
          category denies it. The community owner retains access.
        </p> : null}
        <label className="tp-field">Override<select className="ui-input" value={change || effect} disabled={busy || result.waiting}
          onChange={(event) => setChange(event.currentTarget.value as OverrideEffect)}>
          <option value="inherit">Inherit</option><option value="allow">Allow</option><option value="deny">Deny</option>
        </select></label>
        {kind === 'channels' && result.data.categoryId !== null && result.data.categoryOverrides
          ? <p className="tp-meta">Category override: {result.data.categoryOverrides[permission] || 'inherit'}</p> : null}
        <Button disabled={!change || change === effect || busy || result.waiting} onClick={() => void save()}>Save override</Button>
      </> : null}
      {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
  </div>;
}
