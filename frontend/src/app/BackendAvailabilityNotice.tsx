import { backendAvailability, retryBackendAvailability } from '../platform/backendAvailability';
import { useStore } from '../platform/useStore';
import './backend-availability.css';

export function BackendAvailabilityNotice() {
  const { unavailable, checking } = useStore(backendAvailability);
  return <aside className="trycord-readiness" hidden={!unavailable} aria-label="Connection status">
    <div role="status">
      {unavailable && <><span className="trycord-readiness-label">TRYCORD</span>
      <h2>We’ll be right back</h2>
      <p>{checking ? 'Checking the server…' : 'Trycord can’t reach this server. We’ll keep checking.'}</p></>}
    </div>
    <button type="button" onClick={retryBackendAvailability} aria-disabled={checking}>Retry now</button>
  </aside>;
}
