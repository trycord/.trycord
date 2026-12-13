import { useCallback, useState, type FormEvent } from 'react';
import { request, type ServerMember } from '../../platform/api';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { readable } from '../../screens/PageDirectory';
import { memberLabel } from './MemberManagement';
import { permissionName } from './RoleEditor';

const categories = ['HARASSMENT', 'HATE', 'SPAM', 'SEXUAL_CONTENT', 'VIOLENCE', 'SELF_HARM',
  'IMPERSONATION', 'PRIVACY', 'MISINFORMATION', 'OTHER'];

export function FileMemberReport({ server, member, close }: { server: string; member: ServerMember; close: () => void }) {
  const [category, setCategory] = useState('OTHER');
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const closeDialog = useCallback(() => { if (!busy) close(); }, [busy, close]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim() || busy || sent) return;
    setBusy(true); setError('');
    try {
      await request('POST', '/api/reports', { body: {
        serverId: server, targetType: 'user', targetId: member.id, category, reason: reason.trim(), description: description.trim(),
      } });
      setSent(true);
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  return <Dialog open title={'Report ' + memberLabel(member)} onClose={closeDialog}>
    {sent ? <Notice tone="good">Your report was submitted to community moderation.</Notice> : <form className="tp-stack" onSubmit={(event) => void submit(event)}>
      <p className="tp-description">This report and the details you include will be shared with community moderators.</p>
      <label className="tp-field">Category<select aria-label="Category" className="ui-input" value={category}
        onChange={(event) => setCategory(event.currentTarget.value)} disabled={busy}>
        {categories.map((value) => <option value={value} key={value}>{permissionName(value)}</option>)}
      </select></label>
      <label className="tp-field">Reason<input className="ui-input" required maxLength={255} disabled={busy}
        value={reason} onChange={(event) => setReason(event.currentTarget.value)} /></label>
      <label className="tp-field">Context (optional)<textarea className="ui-input" maxLength={4000} disabled={busy}
        value={description} onChange={(event) => setDescription(event.currentTarget.value)} /></label>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <Button type="submit" disabled={busy || !reason.trim()}>Submit report</Button>
    </form>}
  </Dialog>;
}
