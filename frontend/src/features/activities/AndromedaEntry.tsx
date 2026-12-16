import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { navigate } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { useRead } from '../../screens/PageDirectory';

import { AetherGameStage } from './AetherGameStage';
import './andromeda-activity.css';

const Campaign = lazy(() => import('./AndromedaActivity'));
const open = () => navigate('/home/activities');

export default function AndromedaEntry() {
  const who = useStore(session).user?.id;
  const instance = backendUrl();
  const scope = who && `trycord.andromeda.save.1:${encodeURIComponent(instance)}:${encodeURIComponent(who)}`;
  return <ScopedEntry key={scope} saveKey={scope} />;
}

function ScopedEntry({ saveKey }: { saveKey?: string }) {
  const entry = useRead(async signal => {
    try {
      const result = await request<{ activity: string; mode: string }>(
        'GET', '/api/voice/activities/andromeda/campaign/entry', { signal, cache: 'no-store' },
      );
      return result.activity === 'andromeda' && result.mode === 'campaign';
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      throw error;
    }
  }, [saveKey]);
  if (entry.data === true && saveKey) return <Suspense fallback={<EntryScreen message="Opening Andromeda…" busy />}>
    <Campaign key={saveKey} saveKey={saveKey} onExit={open} />
  </Suspense>;
  return <EntryScreen busy={entry.waiting} retry={entry.error?entry.retry:undefined}
    message={entry.waiting?'Checking campaign access…':entry.error?'Andromeda could not reach the Trycord server.':'Andromeda is not available to this account on this instance.'} />;
}

function EntryScreen({message,busy,retry}:{message:string;busy?:boolean;retry?:()=>void}) {
  return <AetherGameStage title="Andromeda startup" className="tc-andromeda" screen={
    <div className="tc-andromeda-menu"><section className="tc-andromeda-brief" aria-busy={busy}>
      <small>FRONTIER COMMAND</small><h2>Andromeda</h2><p role="status">{message}</p>
      <div className="tc-andromeda-actions">
        {retry?<button type="button" onClick={retry}>Retry connection</button>:null}
        <button type="button" onClick={open}>Return to Trycord</button>
      </div>
    </section></div>
  } />;
}
