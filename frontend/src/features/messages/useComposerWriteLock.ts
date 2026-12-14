import { useRef, useState } from 'react';

// The state drives the controls; the ref claims the write synchronously,
// including keyboard and form events fired before React disables the composer.
export function useComposerWriteLock() {
  const claimed = useRef(false);
  const [sending, setSending] = useState(false);
  return {
    sending,
    beginWrite() {
      if (claimed.current) return false;
      claimed.current = true;
      setSending(true);
      return true;
    },
    finishWrite() {
      claimed.current = false;
      setSending(false);
    },
  };
}
