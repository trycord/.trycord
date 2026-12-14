import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/primitives';

// Cancels only publication. The upload (including E2EE upload) may already
// have reached the server. An in-flight message POST is never retried here.
export function attachmentShare() {
  let phase: 'preparing' | 'cancelled' | 'posting' = 'preparing';
  return {
    cancel() {
      if (phase !== 'preparing') return false;
      phase = 'cancelled';
      return true;
    },
    beginPost() {
      if (phase !== 'preparing') return false;
      phase = 'posting';
      return true;
    },
    get cancelled() { return phase === 'cancelled'; },
  };
}

export function useAttachmentShare() {
  const active = useRef<ReturnType<typeof attachmentShare> | null>(null);
  const [phase, setPhase] = useState<'preparing' | 'cancelled' | 'posting' | null>(null);
  useEffect(() => () => { active.current?.cancel(); }, []);
  const control = phase ? <div className="tb-editing">
    <span role="status">{phase === 'preparing' ? 'Preparing attachment…' : phase === 'posting'
      ? 'Sharing attachment…' : 'Sharing cancelled. Waiting for the upload to finish…'}</span>
    {phase === 'preparing' ? <Button tone="quiet" onClick={() => {
      if (active.current?.cancel()) setPhase('cancelled');
    }}>Cancel sharing</Button> : null}
  </div> : null;
  return { control, start() {
    const attempt = attachmentShare();
    active.current = attempt;
    setPhase('preparing');
    return {
      get cancelled() { return attempt.cancelled; },
      post<T>(go: () => Promise<T>): Promise<T> {
        if (!attempt.beginPost()) return Promise.reject(new Error('Attachment sharing cancelled.'));
        setPhase('posting');
        return go();
      },
      finish() {
        if (active.current !== attempt) return;
        active.current = null;
        setPhase(null);
      },
    };
  } };
}
