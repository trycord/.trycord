import { useEffect, useState } from 'react';
import { winterFrostActive, WINTER_FROST_END, WINTER_FROST_START } from '../../platform/appearancePreset';
import './winter-community-glass.css';

const flakes = [
  [5, 3], [12, 31], [20, 15], [25, 41], [40, 4], [46, 34],
  [52, 16], [60, 44], [72, 10], [79, 32], [90, 8], [95, 29],
];

export function WinterCommunityGlass({ enabled, preview = false }: { enabled?: boolean; preview?: boolean }) {
  const [active, setActive] = useState(winterFrostActive);
  useEffect(() => {
    if (!enabled || preview) return;
    let timer: ReturnType<typeof setTimeout>;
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
  }, [enabled, preview]);
  if (!enabled || (!preview && !active) || Date.now() >= WINTER_FROST_END) return null;
  return <div className="tc-winter-glass" aria-hidden="true" data-eg-material="frosted-glass">
    <div className="tc-winter-snow">{flakes.map(([x, y], i) => <i key={x}
      style={{ left: x + '%', top: y + '%', animationDelay: '-' + (i * 3.7) + 's', animationDuration: (25 + i % 4 * 4) + 's' }} />)}</div>
    <div className="tc-winter-baubles"><i /><i /><i /></div>
  </div>;
}
