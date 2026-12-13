import { SettingsPanel } from '../features/settings/SettingsSurface';
import { useEffect, useState, type FormEvent } from 'react';
import { Api, type DeletionRequest } from '../platform/api';
import { downloadLocalFile } from '../platform/localDownload';
import { Button, Notice, TextField } from '../ui/primitives';

const displayFailure = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';
const deletionStatuses: Record<string, string> = {
  DELETION_REQUESTED: 'Awaiting review',
  UNDER_REVIEW: 'Under review',
  DELETION_PROCESSING: 'In progress',
  DELETED: 'Completed',
  CANCELLED: 'Cancelled',
  REJECTED: 'Rejected',
};

export function AccountDataSettings() {
  const [record, setRecord] = useState<DeletionRequest | null>();
  const [pending, setPending] = useState<'submit' | 'cancel' | null>(null);
  const [form, setForm] = useState<'request' | 'cancel' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    let alive = true;
    Api.deletionRequest().then((result) => {
      if (alive) setRecord(result.request);
    }).catch((failure: unknown) => {
      if (alive) setError(displayFailure(failure));
    });
    return () => { alive = false; };
  }, [attempt]);

  function resetForm(next: typeof form = null) {
    setForm(next); setPassword(''); setConfirmation(''); setReason(''); setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || confirmation !== 'DELETE' || !password) return;
    setPending('submit'); setError('');
    try {
      const result = await Api.requestDeletion({ password, confirm: 'DELETE', reason: reason.trim() || undefined });
      setRecord(result.request);
      resetForm();
    } catch (failure) {
      setError(displayFailure(failure));
    } finally { setPending(null); }
  }

  async function cancel() {
    if (pending) return;
    setPending('cancel'); setError('');
    try {
      const result = await Api.cancelDeletion();
      setRecord(result.request);
      resetForm();
    } catch (failure) {
      setError(displayFailure(failure));
    } finally { setPending(null); }
  }

  async function download() {
    setExporting(true); setExportError('');
    try {
      const payload = await Api.exportMyData();
      downloadLocalFile(JSON.stringify(payload, null, 2), 'trycord-export.json', 'application/json');
    } catch (failure) {
      setExportError(displayFailure(failure));
    } finally { setExporting(false); }
  }

  const cancellable = record?.status === 'DELETION_REQUESTED' || record?.status === 'UNDER_REVIEW';
  const canRequest = record === null || record?.status === 'CANCELLED' || record?.status === 'REJECTED';
  const requestedAt = record?.requestedAt ? new Date(record.requestedAt) : null;

  return <>
    <SettingsPanel id="data" title="Your data">
      {exportError ? <Notice tone="bad">{exportError}</Notice> : null}
      <p className="tb-muted">Download the personal data this instance includes in its account export.</p>
      <div className="tb-form-actions">
        <Button onClick={() => void download()} disabled={exporting}>
          {exporting ? 'Preparing…' : 'Export my data'}
        </Button>
      </div>
    </SettingsPanel>
    <SettingsPanel id="delete-account" title="Delete your account" caution>
      <p className="tb-muted">Send a deletion request to this instance’s administrators. If processed, your account is erased and your existing messages are kept under an anonymised identity. This is not immediate.</p>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {record === undefined ? error
        ? <Button tone="quiet" onClick={() => { setError(''); setAttempt((value) => value + 1); }}>Retry deletion status</Button>
        : <p className="tb-muted" role="status">Reading deletion status…</p>
        : record ? <p role="status" className="tb-muted">
          Request: {deletionStatuses[record.status] || 'Unknown status'}
          {requestedAt && !Number.isNaN(requestedAt.valueOf()) ? ' · ' + requestedAt.toLocaleDateString() : ''}.
        </p> : null}
      {!form ? <div className="tb-form-actions">
        {canRequest ? <Button tone="danger" onClick={() => resetForm('request')}>Request account deletion</Button> : null}
        {cancellable ? <Button tone="quiet" onClick={() => resetForm('cancel')}>Cancel deletion request</Button> : null}
      </div> : null}
      {form === 'request' ? <form className="tb-form" onSubmit={(event) => void submit(event)}>
        <TextField id="delete-account-password" label="Current password" type="password" autoComplete="current-password"
          value={password} onChange={(event) => setPassword(event.target.value)} required disabled={!!pending} />
        <TextField id="delete-account-confirm" label="Type DELETE to confirm" value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)} required disabled={!!pending} />
        <TextField id="delete-account-reason" label="Reason (optional)" maxLength={1000}
          value={reason} onChange={(event) => setReason(event.target.value)} disabled={!!pending} />
        <div className="tb-form-actions">
          <Button tone="danger" type="submit" disabled={!!pending || !password || confirmation !== 'DELETE'}>
            {pending ? 'Sending…' : 'Send deletion request'}
          </Button>
          <Button tone="quiet" onClick={() => resetForm()} disabled={!!pending}>Back</Button>
        </div>
      </form> : null}
      {form === 'cancel' ? <div className="tb-form">
        <p>Withdraw this request and keep your account?</p>
        <div className="tb-form-actions">
          <Button onClick={() => void cancel()} disabled={!!pending}>{pending ? 'Withdrawing…' : 'Withdraw request'}</Button>
          <Button tone="quiet" onClick={() => resetForm()} disabled={!!pending}>Back</Button>
        </div>
      </div> : null}
    </SettingsPanel>
  </>;
}
