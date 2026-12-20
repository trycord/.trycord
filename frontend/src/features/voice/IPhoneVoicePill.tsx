import { useState } from 'react';
import { voiceSession, type VoiceSeat } from '../../platform/legacy';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import './iphone-voice-pill.css';

/** In-app controls for the existing community voice seat, not an OS activity. */
export function IPhoneVoicePill({ seat, roomLink }: { seat: VoiceSeat; roomLink: string }) {
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  async function leave() {
    setLeaving(true);
    setFailed(false);
    try { await voiceSession.leave(); }
    catch { setFailed(true); }
    finally { setLeaving(false); }
  }
  const roomName = seat.channel?.name || 'Voice room';
  return <section className="tb-iphone-voice-strip" aria-label="Active voice room controls">
    <div className="tb-iphone-voice-pill">
      <Link to={roomLink} className="tb-iphone-voice-return" aria-label={'Return to ' + roomName}>
        <Icon name="volume" size={18} />
        <span><strong>{roomName}</strong><small>{seat.listenOnly ? 'Listening only' : 'Voice room'}</small></span>
      </Link>
      <button type="button" className="tb-iphone-voice-action" aria-label="Mute microphone"
        aria-pressed={seat.muted} disabled={leaving || seat.listenOnly}
        onClick={() => voiceSession.setMuted(!seat.muted)}>
        <Icon name={seat.muted ? 'mic-off' : 'mic'} size={18} />
      </button>
      <button type="button" className="tb-iphone-voice-action" data-action="leave"
        aria-label={leaving ? 'Leaving voice room' : 'Leave voice room'} disabled={leaving}
        onClick={() => void leave()}>
        <Icon name="phone-off" size={18} />
      </button>
    </div>
    {failed ? <p className="tb-iphone-voice-error" role="status">Could not leave the room. Try again.</p> : null}
  </section>;
}
