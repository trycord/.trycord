import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ value: T | null; error: unknown; pending: boolean }>({
    value: null, error: null, pending: true,
  });
  useEffect(() => {
    const controller = new AbortController();
    setState({ value: null, error: null, pending: true });
    void load(controller.signal).then((value) => {
      if (!controller.signal.aborted) setState({ value, error: null, pending: false });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ value: null, error, pending: false });
    });
    return () => controller.abort();
  }, [load, version]);
  return { ...state, reload: () => setVersion((n) => n + 1) };
}

export function SurfaceHeader({ kicker, title, lede, actions }: { kicker: string; title: string; lede: string; actions?: ReactNode }) {
  return <header className="tb-page-head tb-account-heading"><div>
    <p className="tb-kicker">{kicker}</p><h1 className="tb-title">{title}</h1><p className="tb-lede">{lede}</p>
  </div>{actions ? <div className="tb-account-actions">{actions}</div> : null}</header>;
}

export function LoadFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <div className="tb-account-stack"><Notice tone="bad">{errorText(error)}</Notice>
    <div><Button tone="quiet" onClick={onRetry}>Retry</Button></div></div>;
}

export function ConfirmRemoval({ title, description, onClose, remove, onDone }: {
  title: string; description: string; onClose: () => void; remove: () => Promise<unknown>; onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await remove(); onDone(); }
    catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }
  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);
  return <Dialog open title={title} description={description} onClose={close}
    actions={<><Button tone="quiet" disabled={busy} onClick={onClose}>Cancel</Button>
      <Button tone="danger" disabled={busy} onClick={() => void submit()}>{busy ? 'Deleting…' : 'Delete'}</Button></>}>
    {error ? <Notice tone="bad">{error}</Notice> : null}
  </Dialog>;
}

export function displayDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '' : date.toLocaleString();
}
