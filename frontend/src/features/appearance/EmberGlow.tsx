import { useEffect, useRef, type CSSProperties } from 'react';
import { voiceSession } from '../../platform/legacy';
import './ember-glow.css';

const sparks = [
  { start: 63, drift: -31, rise: 35, size: 2, delay: -1.4, duration: 7.3 },
  { start: 79, drift: 18, rise: 44, size: 1.5, delay: -4.1, duration: 8.6 },
  { start: 70, drift: -9, rise: 53, size: 1, delay: -2.7, duration: 10.1 },
  { start: 86, drift: 12, rise: 27, size: 2, delay: -6.9, duration: 11.6 },
];

/** Local ambient light below glass. Never wraps or blurs interactive content. */
export function EmberGlow({ placement, channelId }: { placement: 'stage' | 'profile'; channelId?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const updateHidden = () => { node.dataset.tabHidden = String(document.hidden); };
    updateHidden();
    document.addEventListener('visibilitychange', updateHidden);
    const visibility = globalThis.IntersectionObserver ? new IntersectionObserver(([entry]) => {
      node.dataset.inView = String(Boolean(entry?.isIntersecting));
    }) : undefined;
    visibility?.observe(node);
    return () => {
      visibility?.disconnect();
      document.removeEventListener('visibilitychange', updateHidden);
    };
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (!node || placement !== 'stage' || !channelId) return;
    let previous = -1;
    const update = () => {
      const energy = document.hidden ? 0 : Math.round(voiceSession.callVisualLevel(channelId) * 32) / 32;
      if (energy === previous) return;
      previous = energy;
      node.style.setProperty('--eg-call-energy', String(energy));
    };
    update();
    const unsubscribe = voiceSession.subscribe(update);
    document.addEventListener('visibilitychange', update);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', update);
      node.style.removeProperty('--eg-call-energy');
    };
  }, [placement, channelId]);

  return (
    <div ref={ref} className="eg-glow-window" data-placement={placement}
      data-eg-ambient={placement === 'profile' || undefined} aria-hidden="true">
      <div className="eg-glow-gradient" />
      {placement === 'profile' && sparks.map(spark => <span key={spark.start} className="eg-glow-spark" style={{
        '--spark-start': `${spark.start}%`,
        '--spark-drift': `${spark.drift}px`,
        '--spark-rise': `${-spark.rise}px`,
        '--spark-size': `${spark.size}px`,
        '--spark-delay': `${spark.delay}s`,
        '--spark-duration': `${spark.duration}s`,
      } as CSSProperties} />)}
      <div className="eg-glow-glass" />
    </div>
  );
}
