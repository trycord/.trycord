export type MatchHud = {ember:number;frost:number;seconds:number;waiting?:boolean};

function RoundTime({ seconds }: { seconds: number }) {
  const remaining = Math.max(0, Math.ceil(seconds));
  const formatted = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  return <time className="tc-relay-timer" data-low={remaining <= 10} dateTime={'PT' + remaining + 'S'}
    aria-label={remaining + ' seconds remaining'}>{formatted}</time>;
}

export function PracticeHud({hit,total,seconds}:{hit:number;total:number;seconds:number}){
  return <div className="tc-relay-score is-solo" aria-label="Score and time">
    <div><span className="tc-relay-score-label">Practice</span><strong>{hit}/{total} targets</strong></div>
    <div className="tc-relay-targets" aria-hidden="true">
      {Array.from({length:total},(_,i)=><span key={i} data-tagged={i<hit}/>)}
    </div>
    <RoundTime seconds={seconds} />
  </div>;
}

export function VersusHud({score}:{score:MatchHud|null}){
  if(!score||score.waiting)return <p className="tc-relay-score" role="status">{score?'Waiting for the other player…':'Connecting to the arena…'}</p>;
  return <div className="tc-relay-score is-versus" aria-label="Match score and time">
    <div className="tc-relay-score-team" data-team="ember"><span className="tc-relay-score-label">Ember</span><strong>{score.ember}</strong></div>
    <RoundTime seconds={score.seconds} />
    <div className="tc-relay-score-team" data-team="frost"><span className="tc-relay-score-label">Frost</span><strong>{score.frost}</strong></div>
  </div>;
}
