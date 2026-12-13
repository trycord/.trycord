import { useState, type FormEvent } from 'react';
import { platformAdminApi as api } from '../platform/platformAdminApi';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';

const definitions = {
  warn: { label: 'Warn', detail: 'The account stays active. The user receives a warning.' },
  suspend: { label: 'Suspend', detail: 'Temporarily blocks access to this Trycord instance and ends active sessions. A suspension must have an end time.' },
  ban: { label: 'Ban', detail: 'Blocks access to this Trycord instance until a staff member lifts the ban.' },
  lift: { label: 'Lift enforcement', detail: 'Ends the current account suspension or ban.' },
};
type Action = keyof typeof definitions;

export function AdminAccountEnforcement({ id, label, canEnforce, canLift, onSaved }: {
  id: string; label: string; canEnforce: boolean; canLift: boolean; onSaved: (notice: string) => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [hours, setHours] = useState('24');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const invalidDuration = action === 'suspend' && (!Number.isInteger(Number(hours)) || Number(hours) < 1 || Number(hours) > 8760);

  function open(next: Action) {
    setReason(''); setHours('24'); setConfirmed(false); setError('');
    setAction(next);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const why = reason.trim();
    if (!action || busy || !why || why.length > 2000 || invalidDuration || (action === 'ban' && !confirmed)
        || (action === 'lift' ? !canLift : !canEnforce)) return;
    setBusy(true); setError('');
    try {
      if (action === 'lift') await api.liftUser(id, why);
      else if (action === 'warn') await api.enforceUser(id, { actionType: 'WARNING', reason: why });
      else if (action === 'suspend') await api.enforceUser(id, { actionType: 'SUSPENSION', reason: why, expiresInHours: Number(hours) });
      else await api.enforceUser(id, { actionType: 'ACCOUNT_BAN', reason: why, confirm: true });
      setAction(null);
      onSaved(action === 'lift' ? 'Account enforcement lifted.' : action === 'warn' ? 'Warning issued.'
        : action === 'suspend' ? 'Account suspended.' : 'Account banned.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The action was not saved.');
    } finally { setBusy(false); }
  }
  return <Card title="Account enforcement">
    <p className="ta-text">Applies to this Trycord instance, not just one community.</p>
    <div className="tp-actions">
      {canEnforce ? <>
        <Button tone="quiet" onClick={() => open('warn')}>Warn</Button>
        <Button tone="quiet" onClick={() => open('suspend')}>Suspend</Button>
        <Button tone="danger" onClick={() => open('ban')}>Ban</Button>
      </> : null}
      {canLift ? <Button tone="quiet" onClick={() => open('lift')}>Lift enforcement</Button> : null}
    </div>
    {action ? <Dialog open title={definitions[action].label + ': ' + label} onClose={() => { if (!busy) setAction(null); }}>
      <form className="tp-stack" onSubmit={event => void submit(event)}>
        <p>{definitions[action].detail}</p>
        <label className="tp-field">Reason
          <textarea className="ui-input" value={reason} onChange={event => setReason(event.currentTarget.value)}
            maxLength={2000} required disabled={busy} />
        </label>
        {action === 'suspend' ? <label className="tp-field">Duration in hours
          <input className="ui-input" type="number" step={1} min={1} max={8760} required
            value={hours} onChange={event => setHours(event.currentTarget.value)} disabled={busy} />
        </label> : null}
        {action === 'ban' ? <label className="tb-inline-field">
          <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.currentTarget.checked)} disabled={busy} />
          {' '}I confirm this instance-wide ban.
        </label> : null}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        <div className="tp-actions">
          <Button tone="quiet" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
          <Button tone={action === 'ban' || action === 'suspend' ? 'danger' : 'primary'} type="submit"
            disabled={busy || !reason.trim() || invalidDuration || (action === 'ban' && !confirmed)}>
            {busy ? 'Saving…' : 'Confirm ' + definitions[action].label.toLowerCase()}
          </Button>
        </div>
      </form>
    </Dialog> : null}
  </Card>;
}
