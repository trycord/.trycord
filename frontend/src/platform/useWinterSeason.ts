import { useEffect, useState } from 'react';
import { winterFrostActive, WINTER_FROST_END, WINTER_FROST_START } from './appearancePreset';

/** Keep an open tab current at midnight, including after device sleep. */
export function useWinterSeason(enabled = true) {
  const [active, setActive] = useState(winterFrostActive);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function sync() {
      clearTimeout(timer);
      const now = Date.now();
      setActive(winterFrostActive(now));
      const next = now < WINTER_FROST_START ? WINTER_FROST_START : now < WINTER_FROST_END ? WINTER_FROST_END : null;
      if (next !== null) timer = setTimeout(sync, Math.min(next - now, 2_147_483_647));
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', sync); };
  }, [enabled]);
  return enabled && active;
}
