import { useEffect, useRef, useState } from 'react';
import { request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice, Switch } from '../ui/primitives';
type Status = { available: boolean; pending: boolean; supervisor: string | null; nonce: string | null; supported?: boolean; enabled?: boolean; reason?: string | null };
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
  async function checkSupervisor() {
    if (busy) return;
    setBusy(true); setMessage('');
    try { setStatus(await request<Status>('GET', endpoint)); }
    catch { setStatus(null); setMessage('Restart status unavailable. Check backend health.'); }
    finally { setBusy(false); }
  }
  async function setEnabled(enabled: boolean) {
    if (busy || blocked || status?.pending || (enabled && !status?.supported)) return;
    setBusy(true); setMessage('');
    try {
      const updated = await request<Status>('PUT', endpoint + '/policy', { body: { enabled } });
      setStatus(updated);
      setMessage(updated.available ? 'Supervised restarts enabled. You can now restart the backend.' : enabled ? 'Saved, but supervisor verification is unavailable.' : 'Dashboard restarts disabled.');
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : 'Could not save restart configuration.');
    } finally { setBusy(false); }
  }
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
    {status?.supported !== undefined ? <>
      <div className="ta-config-row-head"><span>Enable supervised restarts from this dashboard</span>
        <Switch label="Enable supervised restarts" checked={status.enabled === true} disabled={busy || blocked || status.pending || (!status.supported && !status.enabled)}
          onChange={value => void setEnabled(value)} /></div>
      <p className="ta-config-copy">{status.supported ? 'Supervisor verified: ' + status.supervisor + '. This setting takes effect immediately, without restarting.' : status.reason || 'This process is not running under a verified supervisor.'}</p>
    </> : status && !status.available ? <p className="ta-config-copy">This backend build requires a host-side restart opt-in. Update the backend to use dashboard-managed restarts.</p> : null}
    {!status?.supported && !status?.available ? <Button tone="quiet" disabled={busy} onClick={() => void checkSupervisor()}>Check supervisor</Button> : null}
    {blocked ? <p className="ta-config-copy">Save or discard your pending settings edits first.</p> : null}
    {message ? <Notice tone="info">{message}</Notice> : null}
    {status?.available ? <Button tone="danger" disabled={blocked || busy || attempted.current || !status?.available || !status?.nonce || !!status?.pending} onClick={() => setConfirm(true)}>Restart backend</Button> : null}
    <Dialog open={confirm} title="Restart backend?" description="Connections may be interrupted briefly. The supervisor must already be configured to bring this backend back online." onClose={() => setConfirm(false)}
      actions={<><Button tone="quiet" onClick={() => setConfirm(false)}>Cancel</Button><Button tone="danger" disabled={blocked || busy || attempted.current || !status?.available || !status?.nonce || !!status?.pending} onClick={() => void restart()}>Confirm backend restart</Button></>} />
  </section>;
}
