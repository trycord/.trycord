import { useId } from 'react';
import { Button } from '../../ui/primitives';
import './relay-round-results.css';

export type RelayStanding = {team:number;slot:number;bot:boolean;you:boolean;eliminations:number;defeats:number};
type Shared = { secondsLeft?: number; mapName?: string };
export type RelayRoundResult = Shared & (
  | { kind: 'practice'; hit: number; total: number }
  | { kind: 'versus'; ember: number; frost: number; winner: 'ember' | 'frost' | 'draw' | null; standings?: RelayStanding[] }
);

function readClock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export default function RelayRoundResults({ result, onExit, exitLabel = 'Leave results', onReplay }: {
  result: RelayRoundResult; onExit: () => void; exitLabel?: string; onReplay?: () => void;
}) {
  const titleId = useId();
  const summaryId = useId();
  const winner = result.kind === 'versus' ? result.winner : null;
  const title = result.kind === 'practice' ? 'Practice complete'
    : winner === 'ember' ? 'Ember wins'
    : winner === 'frost' ? 'Frost wins'
    : winner === 'draw' ? 'Draw'
    : 'Match ended';
  return <section className="tc-relay-results" aria-labelledby={titleId} data-winner={winner || undefined}>
    <header>
      <p className="tc-relay-results-kicker">{result.kind === 'practice' ? 'Solo practice' : 'Team Tag'}{result.mapName ? ' · ' + result.mapName : ''}</p>
      <h2 id={titleId} tabIndex={-1} data-relay-results-heading aria-describedby={summaryId}>{title}</h2>
      <p className="tc-relay-results-summary" id={summaryId}>{result.kind === 'practice'
        ? `${result.hit} of ${result.total} targets tagged.`
        : `Final score: Ember ${result.ember}, Frost ${result.frost}.`}</p>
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
    {result.kind === 'versus' && result.standings?.length ? <div className="tc-relay-standing-scroll">
      <table className="tc-relay-standings">
        <caption>Match scoreboard</caption>
        <thead><tr><th scope="col">Operative</th><th scope="col">Tags</th><th scope="col">Defeats</th></tr></thead>
        <tbody>{result.standings.map(row => <tr key={row.team + ':' + row.slot} data-team={row.team === 0 ? 'ember' : 'frost'}>
          <th scope="row">{row.you ? 'You' : row.bot ? 'AI ' + row.slot : 'Player ' + row.slot}{' '}
            <span>{row.team === 0 ? 'Ember' : 'Frost'}</span>
          </th>
          <td>{row.eliminations}</td><td>{row.defeats}</td>
        </tr>)}</tbody>
      </table>
    </div> : null}
    <div className="tc-relay-result-actions">
      {result.kind === 'practice' && onReplay ? <Button onClick={onReplay}>Practice again</Button> : null}
      <Button tone="quiet" data-relay-results-exit onClick={onExit}>{exitLabel}</Button>
    </div>
  </section>;
}
