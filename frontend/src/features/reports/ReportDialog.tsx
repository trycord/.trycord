import { useState, type FormEvent } from 'react';
import { request } from '../../platform/api';
import { Link } from '../../ui/Link';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';

const categories = [
  ['HARASSMENT', 'Harassment'], ['HATE', 'Hate'], ['SPAM', 'Spam or scams'],
  ['SEXUAL_CONTENT', 'Sexual content'], ['VIOLENCE', 'Violence'], ['SELF_HARM', 'Self-harm'],
  ['IMPERSONATION', 'Impersonation'], ['PRIVACY', 'Privacy'], ['MISINFORMATION', 'Misinformation'], ['OTHER', 'Other'],
] as const;

export type MessageReportScope = { targetType: 'message'; serverId: string } | { targetType: 'dm' };
export type ReportTarget = (MessageReportScope | { targetType: 'user'; serverId?: string }) & { targetId: string };

export function ReportDialog({ target, title, encrypted, close }: {
  target: ReportTarget; title: string; encrypted?: boolean; close: () => void;
}) {
  const [category, setCategory] = useState('OTHER');
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<string | null>(null);
  const community = 'serverId' in target && !!target.serverId;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason.trim() || busy || receipt) return;
    setBusy(true); setError('');
    try {
      // Only IDs, category and what the reporter explicitly typed leave the
      // client. Never attach decrypted messages or files to this request.
      const result = await request<{ id: string }>('POST', '/api/reports', {
        body: { ...target, category, reason: reason.trim(), description: description.trim() },
      });
      if (!result?.id) throw new Error('Trycord did not return a report receipt.');
      setReceipt(result.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The report could not be sent.');
    } finally { setBusy(false); }
  }

  return <Dialog open title={title} onClose={() => { if (!busy) close(); }}>
    {receipt ? <div className="tb-stack">
      <Notice tone="good">Report submitted.</Notice>
      <Link to="/settings/privacy" className="ui-button ui-button--quiet tp-link" onClick={close}>View My reports in Privacy</Link>
    </div> : <form className="tp-stack" onSubmit={(event) => void submit(event)}>
      <p className="tp-description">This goes to {community ? 'the community moderation queue' : 'this instance’s Trust & Safety team'}. Include only details you want them to read.</p>
      {encrypted ? <p className="tp-description">Trycord does not attach decrypted text to this report. Anything you type below is shared with the reviewers.</p> : null}
      <label className="tp-field">Category<select className="ui-input" value={category}
        onChange={(event) => setCategory(event.currentTarget.value)} disabled={busy}>
        {categories.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
      </select></label>
      <label className="tp-field">Reason<input className="ui-input" required maxLength={255} disabled={busy}
        value={reason} onChange={(event) => setReason(event.currentTarget.value)} /></label>
      <label className="tp-field">Context (optional)<textarea className="ui-input" maxLength={4000} disabled={busy}
        value={description} onChange={(event) => setDescription(event.currentTarget.value)} /></label>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tp-actions">
        <Button type="button" tone="quiet" disabled={busy} onClick={close}>Cancel</Button>
        <Button type="submit" disabled={busy || !reason.trim()}>{busy ? 'Submitting…' : 'Submit report'}</Button>
      </div>
    </form>}
  </Dialog>;
}
