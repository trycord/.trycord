import { useId, useState } from 'react';
import { parseClientQuality, type ClientQuality } from './clientRenderQuality';

const labels: Record<ClientQuality, string> = {
  potato: 'Potato', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', adaptive: 'Adaptive',
};

export function useActivityGraphics(key: string) {
  const [quality, setQuality] = useState<ClientQuality>(() => {
    try { return parseClientQuality(window.localStorage.getItem(key)); } catch { return 'medium'; }
  });
  return { quality, setQuality(value: string) {
    const next = parseClientQuality(value);
    setQuality(next);
    try { window.localStorage.setItem(key, next); } catch { /* Optional local preference. */ }
  } };
}

export function ActivityGraphicsSelect({ quality, setQuality }: ReturnType<typeof useActivityGraphics>) {
  const explanation = useId();
  return <><label>Graphics
    <select value={quality} aria-describedby={quality === 'adaptive' ? explanation : undefined} onChange={event => setQuality(event.currentTarget.value)}>
      {(Object.keys(labels) as ClientQuality[]).map(level => <option key={level} value={level}>{labels[level]}</option>)}
    </select>
  </label>
  {quality === 'adaptive' ? <small id={explanation}>Adjusts render resolution in motion. Local to this device.</small> : null}</>;
}
