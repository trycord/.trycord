// Home, rebuilt from zero: the communities this account is a member of.
//
// GET /api/servers is the same authoritative list the current client reads.
// Nothing here is invented - a field the rebuild has not verified is not
// shown, and a screen it has not ported yet is said so rather than linked to
// as a dead end.

import { useEffect, useState } from 'react';

import { Api, type ServerSummary, type SessionUser } from '../platform/api';
import { navigate } from '../platform/router';
import { signOut } from '../platform/session';
import { Button, Card, Notice } from '../ui/primitives';

export function Home({ user }: { user: SessionUser | null }) {
  const [servers, setServers] = useState<ServerSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let live = true;
    Api.servers()
      .then((rows) => { if (live) setServers(Array.isArray(rows) ? rows : []); })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'The communities could not be read.');
      });
    return () => { live = false; };
  }, []);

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
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Your places</p>
          <h1 className="tb-title">{user ? user.displayName || user.username : 'Trycord'}</h1>
          <p className="tb-lede">The communities you are in, newest first.</p>
        </div>
        <Button tone="quiet" onClick={() => void leave()} disabled={leaving}>
          {leaving ? 'Signing out…' : 'Sign out'}
        </Button>
      </header>

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <Card title="Communities">
        {servers === null ? (
          <p className="tb-muted" role="status">Reading your communities…</p>
        ) : servers.length === 0 ? (
          <p className="tb-muted">You are not in a community yet.</p>
        ) : (
          <ul className="tb-list">
            {servers.map((server) => (
              <li key={server.id} className="tb-list-row">
                <span className="tb-server-glyph" aria-hidden="true">
                  {String(server.name || '?').slice(0, 1).toUpperCase()}
                </span>
                <span className="tb-list-main">
                  <span className="tb-list-title">{server.name}</span>
                  <span className="tb-list-sub">
                    {server.slug ? '/' + server.slug : server.id}
                    {server.member_count ? ' · ' + server.member_count + ' members' : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="tb-muted tb-footnote">
        This is the ground-zero rebuild. It talks to the same instance as the current
        client. Screens move over one at a time, and the current client stays until
        the last one does.
      </p>
    </main>
  );
}
