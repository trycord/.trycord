import { useId, useRef, useState } from 'react';

export function usePanelWidth(key: string, initial: number, min: number, max: number) {
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));
  const storageKey = 'trycord.emberframe.' + key + '.width';
  const [width, setWidth] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw && /^\d+$/.test(raw) ? clamp(Number(raw)) : initial;
    } catch { return initial; }
  });
  return [width, (next: number, save: boolean) => {
    const number = clamp(next);
    setWidth(number);
    if (save) try { localStorage.setItem(storageKey, String(number)); } catch { /* Width still works in this session. */ }
  }] as const;
}

export function PanelDivider({ label, value, min, max, reverse = false, onChange }: {
  label: string; value: number; min: number; max: number; reverse?: boolean;
  onChange: (value: number, save: boolean) => void;
}) {
  const id = useId();
  const drag = useRef<{ id: number; x: number; value: number } | null>(null);
  const sign = reverse ? -1 : 1;
  return <div id={id} role="separator" aria-label={label} aria-orientation="vertical" aria-valuenow={value}
    aria-valuemin={min} aria-valuemax={max} tabIndex={0} className="tf-panel-divider" data-reverse={reverse || undefined}
    onKeyDown={event => {
      const next = event.key === 'Home' ? min : event.key === 'End' ? max
        : event.key === 'ArrowLeft' ? value - 12 * sign : event.key === 'ArrowRight' ? value + 12 * sign : null;
      if (next === null) return;
      event.preventDefault();
      onChange(next,true);
    }}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.currentTarget.focus({preventScroll:true});
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current={id:event.pointerId,x:event.clientX,value};
    }}
    onPointerMove={event => {
      if (drag.current?.id === event.pointerId) onChange(drag.current.value + (event.clientX - drag.current.x) * sign, false);
    }}
    onPointerUp={event => {
      if (drag.current?.id !== event.pointerId) return;
      onChange(drag.current.value + (event.clientX - drag.current.x) * sign, true);
      drag.current=null;
    }}
    onLostPointerCapture={() => { drag.current=null; }} />;
}
