import { useEffect, useRef, useState } from 'react';
import { voiceSession, type VoiceDevice, type VoiceSeat } from '../platform/legacy';
import { Button, Card, Notice } from '../ui/primitives';
import './voice-media.css';

function DevicePicker({ label, devices, active, disabled, onSelect }: {
  label: string;
  devices: VoiceDevice[];
  active: string;
  disabled: boolean;
  onSelect: (device: string) => void;
}) {
  const options = devices.filter(device => device.id && device.id !== 'default');
  const unavailable = !!active && active !== 'default' && !options.some(device => device.id === active);
  const value = active === 'default' ? '' : active;
  return <label className="tb-voice-device">
    <span className="ui-field-label">{label}</span>
    <select className="ui-input" aria-label={label} value={value}
      disabled={disabled || (!options.length && !unavailable)} onChange={event => onSelect(event.target.value)}>
      <option value="">System default</option>
      {unavailable ? <option value={value} disabled>Previously selected device is unavailable</option> : null}
      {options.map(device => <option key={device.id} value={device.id}>{device.label}</option>)}
    </select>
  </label>;
}

export function VoiceDevices({ seat, run, pending, embedded = false }: {
  seat: VoiceSeat;
  run: (result: () => Promise<unknown>) => void;
  pending: boolean;
  embedded?: boolean;
}) {
  const controls = <>
    <div className="tb-voice-device-grid">
      <DevicePicker label="Microphone" devices={seat.inputs} active={seat.inputDeviceId}
        disabled={pending} onSelect={device => run(() => voiceSession.setInputDevice(device))} />
      {seat.canChooseOutput ?
        <DevicePicker label="Speaker" devices={seat.outputs} active={seat.outputDeviceId}
          disabled={pending} onSelect={device => run(() => voiceSession.setOutputDevice(device))} />
        : <p className="tb-muted">This browser uses its system speaker setting.</p>}
    </div>
    <div className="tb-voice-actions">
      <Button tone="quiet" disabled={pending} onClick={() => run(() => voiceSession.refreshDevices())}>Refresh devices</Button>
      {seat.listenOnly ? <Button tone="quiet" disabled={pending} onClick={() => run(() => voiceSession.enableMic())}>Enable microphone</Button> : null}
    </div>
  </>;
  return embedded ? <div className="tc-call-device-controls">{controls}</div> : <Card title="Audio devices">{controls}</Card>;
}

export function SharedScreen({ stream, label, badge = false }: { stream: MediaStream; label: string; badge?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(true);
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    const tracks = stream.getVideoTracks();
    const update = () => setUnavailable(!tracks.some(track => track.readyState === 'live' && !track.muted));
    node.srcObject = new MediaStream(tracks);
    update();
    for (const track of tracks) {
      for (const event of ['mute', 'unmute', 'ended']) track.addEventListener(event, update);
    }
    return () => {
      node.srcObject = null;
      for (const track of tracks) {
        for (const event of ['mute', 'unmute', 'ended']) track.removeEventListener(event, update);
      }
    };
  }, [stream]);
  return <figure className="tb-voice-screen">
    <figcaption>{label}{badge && !unavailable ? <span className="tb-call-live">Live</span> : null}</figcaption>
    <video ref={video} className="tb-voice-video" autoPlay playsInline muted controls hidden={unavailable}
      aria-label={label} />
    {unavailable ? <p className="tb-muted">The shared picture is not currently available.</p> : null}
  </figure>;
}

export function VoiceScreens({ seat }: { seat: VoiceSeat }) {
  const entries = Object.entries(seat.sharedScreens);
  if (!entries.length) return null;
  return <Card title="Shared screens">
    <Notice>Shared screens are displayed without audio. Room audio stays in your voice controls.</Notice>
    <div className="tb-voice-screen-grid">
      {entries.map(([userId, stream]) => {
        const owner = seat.participants.find(participant => String(participant.userId) === userId);
        return <SharedScreen key={userId} stream={stream}
          label={owner?.displayName || owner?.username ? 'Screen shared by ' + (owner.displayName || owner.username) : 'Shared screen'} />;
      })}
    </div>
  </Card>;
}
