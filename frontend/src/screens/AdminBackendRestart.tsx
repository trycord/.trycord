import { useEffect, useRef, useState } from 'react';
import { request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
type Status = { available: boolean; pending: boolean; supervisor: string | null; nonce: string | null };
const endpoint = '/api/admin/diagnostics/restart';

// A restart is a discrete operator action, never a setting saved in a batch.
export function AdminBackendRestart({ blocked = false }: { blocked?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const attempted = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<Status>('GET', endpoint, { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setStatus(value);
    }).catch(() => { if (!controller.signal.aborted) setMessage('Restart status unavailable. This backend may not support dashboard restarts.'); });
    return () => controller.abort();
  }, []);
  async function restart() {
    if (attempted.current || blocked || !status?.available || !status.nonce || status.pending) return;
    attempted.current = true;
    setConfirm(false); setBusy(true); setMessage('');
    try {
      const accepted = await request<Status>('POST', endpoint, { body: { confirmation: 'restart backend', nonce: status.nonce } });
      setStatus(accepted);
      setMessage('Restart requested. Clients may reconnect briefly. Check service health before requesting another restart.');
    } catch {
      // A closed connection is not proof of failure; never resend an uncertain action.
      setMessage('Restart could not be confirmed. Check service health before attempting another restart.');
    } finally { setBusy(false); }
  }
  return <section className="ta-config-row" aria-label="Backend restart">
    <div className="ta-config-row-head"><strong>Backend restart</strong><span>{status?.pending ? 'Pending' : status?.available ? 'Available' : 'Unavailable'}</span></div>
    <p className="ta-config-copy">Gracefully restart this supervised API process and apply saved restart-required settings. No updates are pulled and no other service is restarted. Normal startup migration checks still apply to the currently installed build.</p>
    {status && !status.available ? <p className="ta-config-copy">A host administrator must explicitly enable supervised restarts in deployment configuration.</p> : null}
    {blocked ? <p className="ta-config-copy">Save or discard your pending settings edits first.</p> : null}
    {message ? <Notice tone="info">{message}</Notice> : null}
    <Button tone="danger" disabled={blocked || busy || attempted.current || !status?.available || !status?.nonce || !!status?.pending} onClick={() => setConfirm(true)}>Restart backend</Button>
    <Dialog open={confirm} title="Restart backend?" description="Connections may be interrupted briefly. The supervisor must already be configured to bring this backend back online." onClose={() => setConfirm(false)}
      actions={<><Button tone="quiet" onClick={() => setConfirm(false)}>Cancel</Button><Button tone="danger" disabled={blocked || busy || attempted.current || !status?.available || !status?.nonce || !!status?.pending} onClick={() => void restart()}>Confirm backend restart</Button></>} />
  </section>;
}
