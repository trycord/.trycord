import { useEffect, useState } from 'react';
import { Button, Notice } from './primitives';

export function readable(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
export function DateLabel({ value }: { value?: string }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.valueOf())) return null;
  return <time dateTime={date.toISOString()}>{date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  })}</time>;
}
export function LoadState({ error, waiting, empty, retry }: {
  error?: string | null; waiting?: string | boolean; empty?: string; retry?: () => void;
}) {
  if (error) return <div className="tp-status"><Notice tone="bad">{error}</Notice>
    {retry ? <Button tone="quiet" onClick={retry}>Try again</Button> : null}</div>;
  if (waiting) return <p className="tp-empty tp-loading" role="status">
    <span className="tp-loading-mark" aria-hidden="true" />
    {typeof waiting === 'string' ? waiting : 'Loading…'}
  </p>;
  return empty ? <p className="tp-empty">{empty}</p> : null;
}

type ReadState<T> = { data: T | null; error: string | null; waiting: boolean; retry: () => void };
export function useRead<T>(load: (signal: AbortSignal) => Promise<T>, dependencies: readonly unknown[]): ReadState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setWaiting(true);
    setError(null);
    setData(null);
    void load(controller.signal).then((value) => {
      if (!controller.signal.aborted) setData(value);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(readable(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setWaiting(false);
    });
    return () => controller.abort();
  }, [...dependencies, version]);
  return { data, error, waiting, retry: () => setVersion((previous) => previous + 1) };
}
