import { useEffect, useState } from 'react';
import { platformAdminApi as api } from '../platform/platformAdminApi';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';

type Props = { id: string; label: string; canManage: boolean; onSaved: (message: string) => void };

export function AdminAccountApproval({ id, label, canManage, onSaved }: Props) {
  // Remount the action state when the staff member changes records or loses access.
  return canManage ? <PendingAccountApproval key={id} id={id} label={label} onSaved={onSaved} /> : null;
}

function PendingAccountApproval({ id, label, onSaved }: Omit<Props, 'canManage'>) {
  const [pending, setPending] = useState(false);
  const [checking, setChecking] = useState(true);
  const [checkError, setCheckError] = useState(false);
  const [check, setCheck] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setCheckError(false);
    void api.approvals(controller.signal).then(result => {
      if (!controller.signal.aborted) setPending(result.enabled && result.pending.some(account => account.id === id));
    }).catch(() => {
      if (!controller.signal.aborted) setCheckError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => controller.abort();
  }, [id, check]);

  async function approve() {
    if (!pending || !open || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.approveAccount(id);
      setPending(false);
      setOpen(false);
      onSaved('Registration approved.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The registration was not approved.');
    } finally { setBusy(false); }
  }
  if (checking) return <p role="status">Checking registration status…</p>;
  if (checkError) return <Card title="Registration approval">
    <Notice tone="bad">Could not check whether this registration is pending.</Notice>
    <Button tone="quiet" onClick={() => setCheck(value => value + 1)}>Retry registration check</Button>
  </Card>;
  if (!pending) return null;
  return <Card title="Registration approval">
    <p className="ta-text">This account is waiting for manual approval.</p>
    <Button tone="quiet" onClick={() => { setError(''); setOpen(true); }}>Review account approval</Button>
    {open ? <Dialog open title={'Approve registration: ' + label}
      description="This clears the manual registration check. Other sign-in requirements still apply."
      onClose={() => { if (!busy) setOpen(false); }}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <div className="tp-actions">
        <Button tone="quiet" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button disabled={busy} onClick={() => void approve()}>{busy ? 'Approving…' : 'Approve account'}</Button>
      </div>
    </Dialog> : null}
  </Card>;
}
