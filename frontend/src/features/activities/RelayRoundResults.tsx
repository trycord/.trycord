import { useId } from 'react';
import { Button } from '../../ui/primitives';
import './relay-round-results.css';

type Shared = { secondsLeft?: number; mapName?: string };
export type RelayRoundResult = Shared & (
  | { kind: 'practice'; hit: number; total: number }
  | { kind: 'versus'; ember: number; frost: number; winner: 'ember' | 'frost' | 'draw' | null }
);

function readClock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export default function RelayRoundResults({ result, onExit, exitLabel = 'Leave results', onReplay }: {
  result: RelayRoundResult; onExit: () => void; exitLabel?: string; onReplay?: () => void;
}) {
  const titleId = useId();
  const winner = result.kind === 'versus' ? result.winner : null;
  const title = result.kind === 'practice' ? 'Practice complete'
    : winner === 'ember' ? 'Ember wins'
    : winner === 'frost' ? 'Frost wins'
    : winner === 'draw' ? 'Draw'
    : 'Match ended';
  return <section className="tc-relay-results" aria-labelledby={titleId} data-winner={winner || undefined}>
    <header>
      <p className="tc-relay-results-kicker">{result.kind === 'practice' ? 'Solo practice' : 'Team Tag'}{result.mapName ? ' · ' + result.mapName : ''}</p>
      <div role="status"><h2 id={titleId}>{title}</h2></div>
    </header>
    <dl className="tc-relay-result-stats">
      {result.kind === 'practice' ? <div>
        <dt>Targets tagged</dt><dd>{result.hit} <span>of {result.total}</span></dd>
      </div> : <>
        <div data-team="ember" data-won={winner === 'ember'}><dt>Ember score</dt><dd>{result.ember}</dd></div>
        <div data-team="frost" data-won={winner === 'frost'}><dt>Frost score</dt><dd>{result.frost}</dd></div>
      </>}
      {typeof result.secondsLeft === 'number' && Number.isFinite(result.secondsLeft)
        ? <div><dt>Time remaining</dt><dd>{readClock(result.secondsLeft)}</dd></div> : null}
    </dl>
    <div className="tc-relay-result-actions">
      {result.kind === 'practice' && onReplay ? <Button onClick={onReplay}>Practice again</Button> : null}
      <Button tone="quiet" onClick={onExit}>{exitLabel}</Button>
    </div>
  </section>;
}
