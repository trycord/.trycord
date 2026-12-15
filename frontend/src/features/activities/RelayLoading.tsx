import './relay-loading.css';

const stages = {
  launch: ['Opening Relay…', 'Loading the activity.'],
  availability: ['Checking Relay availability…', 'Reading this instance’s activity settings.'],
  access: ['Checking channel access…', 'Verifying that Relay can open in this channel.'],
  arena: ['Preparing the arena…', 'Loading the arena and game controls.'],
  lobbies: ['Opening private lobbies…', 'Loading lobby controls.'],
  quick: ['Opening Quick Play…', 'Loading matchmaking controls.'],
  joining: ['Joining the queue…', 'Waiting for the server to confirm your place.'],
  queued: ['Looking for a human opponent…', 'Keep this screen open to see when a match is ready.'],
  leaving: ['Leaving Quick Play…', 'Waiting for the server to confirm.'],
  sync: ['Connecting to the arena…', 'Waiting for the first match update.'],
  staging: ['Waiting for the other player…', 'The match has not started yet.'],
} as const;

export default function RelayLoading({stage, compact=false, frame=false}: {
  stage: keyof typeof stages; compact?: boolean; frame?: boolean;
}) {
  const [title, detail] = stages[stage];
  return <div className="tc-relay-loading" role="status" data-relay-loading={stage}
    data-compact={compact || undefined} data-frame={frame || undefined}>
    <span className="tc-relay-loading-glyph" aria-hidden="true"><i /><i /><i /></span>
    <div><strong>{title}</strong>{compact ? null : <p>{detail}</p>}</div>
  </div>;
}
