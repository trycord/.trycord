import { useEffect, useState } from 'react';
import { countdownAt, watchCountdown } from '../../../../public/js/new-year-clock.mjs';
import '../../../../public/css/new-year-countdown.css';

export function NewYearCountdown() {
  const [state, setState] = useState(countdownAt);
  useEffect(() => watchCountdown(setState), []);
  if (state.phase === 'hidden') return null;
  const celebrate = state.phase === 'celebrate';
  return <aside className="tc-new-year" data-phase={state.phase} aria-label="Trycord New Year celebration">
    {celebrate && <div className="tc-new-year-fireworks" aria-hidden="true"><i /><i /><i /></div>}
    <div>
      <span className="tc-new-year-kicker">Trycord · New Year 2027</span>
      <h2>{celebrate ? 'Happy New Year!' : 'Counting down to 2027'}</h2>
      <p>{celebrate ? 'Here’s to another year of community.' : 'Midnight in Bucharest · UTC+2'}</p>
    </div>
    {!celebrate && <div className="tc-new-year-clock" role="timer" aria-live="off">
      <span><strong>{state.hours}</strong><small>Hours</small></span>
      <span><strong>{state.minutes}</strong><small>Minutes</small></span>
      <span><strong>{state.seconds}</strong><small>Seconds</small></span>
    </div>}
  </aside>;
}
