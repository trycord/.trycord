import { useCallback, useEffect, useRef, useState } from 'react';
import { conversationEncryption as encryption } from '../../platform/legacy';
import { Link } from '../../ui/Link';
import { Dialog } from '../../ui/overlays';
import { Button, ContextAction, Notice } from '../../ui/primitives';

const labels: Record<string, string> = {
  'not-encrypted': 'Not end-to-end encrypted',
  encrypted: 'End-to-end encrypted',
  mixed: 'Not fully encrypted: some devices do not have the key.',
  'key-changed': 'The encryption key changed. Compare safety numbers before sending anything sensitive.',
};

export function EncryptionControl({ id }: { id: string }) {
  const [status, setStatus] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++generation.current;
    try {
      const next = await encryption.status(id);
      if (version === generation.current) { setStatus(next); setError(''); }
    } catch (failure) {
      if (version === generation.current) {
        setStatus(null);
        setError(failure instanceof Error ? failure.message : 'Encryption status could not be checked.');
      }
    }
  }, [id]);

  useEffect(() => {
    void refresh();
    const off = encryption.watch(id, () => { void refresh(); });
    return () => { off(); generation.current++; };
  }, [id, refresh]);

  const dismiss = useCallback(() => {
    if (!busy) { setVisible(false); setConfirm(false); }
  }, [busy]);
  const rotating = status === 'key-changed' || status === 'mixed';

  return <>
    <ContextAction icon={status === 'encrypted' ? 'lock' : 'shield'} label="Encryption"
      aria-haspopup="dialog" onClick={() => { setVisible(true); void refresh(); }} />
    {visible ? <Dialog open title="Conversation encryption" onClose={dismiss}>
      <div className="tb-stack">
        <p role="status">{status ? labels[status] || 'Unknown encryption state.' : 'Encryption status unavailable.'}</p>
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {status === 'not-encrypted' || rotating ? confirm
          ? <><p>A new key will be shared with eligible devices. Previously unencrypted messages won’t become encrypted.</p>
            <div className="tb-form-actions">
              <Button tone="quiet" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
              <Button disabled={busy} onClick={async () => {
                if (busy) return;
                setBusy(true);
                setError('');
                try { setStatus(await encryption.enable(id)); setConfirm(false); }
                catch (failure) { setError(failure instanceof Error ? failure.message : 'The encryption key could not be published.'); }
                finally { setBusy(false); }
              }}>{busy ? 'Publishing…' : 'Publish encryption key'}</Button>
            </div></>
          : <Button tone="quiet" onClick={() => setConfirm(true)}>
            {rotating ? 'Refresh encryption key' : 'Enable encryption'}
          </Button> : null}
        <Link to="/settings/encryption">Manage devices and safety numbers</Link>
      </div>
    </Dialog> : null}
  </>;
}
