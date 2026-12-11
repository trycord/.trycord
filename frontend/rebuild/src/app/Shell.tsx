// The frame every signed-in screen sits in: the bar, the places that are
// really ported, and the one way out. A nav entry is added when its screen
// exists - never before, so nothing here is a dead door.

import { useState, type ReactNode } from 'react';

import { navigate } from '../platform/router';
import { signOut } from '../platform/session';
import { Link } from '../ui/Link';
import { Button } from '../ui/primitives';
import mark from '../../../assets/trycord-assets/app/favicon.svg';

export function Shell({ children }: { children: ReactNode }) {
  const [leaving, setLeaving] = useState(false);

  async function leave(): Promise<void> {
    setLeaving(true);
    try {
      await signOut();
      navigate('/login');
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="tb-shell">
      <header className="tb-bar">
        <Link className="tb-bar-brand" to="/">
          <img src={mark} alt="" width="20" height="20" />
          <span>Trycord</span>
        </Link>
        <nav className="tb-bar-nav" aria-label="Main">
          <Link to="/">Home</Link>
          <Link to="/settings/privacy">Privacy</Link>
          <Link to="/settings/notifications">Notifications</Link>
        </nav>
        <Button tone="quiet" onClick={() => void leave()} disabled={leaving}>
          {leaving ? 'Signing out…' : 'Sign out'}
        </Button>
      </header>
      <div className="tb-stage">{children}</div>
    </div>
  );
}
