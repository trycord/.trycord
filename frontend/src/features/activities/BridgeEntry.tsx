import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { navigate } from '../../platform/router';
import { useRead } from '../../screens/PageDirectory';

import { AetherGameStage } from './AetherGameStage';
import './bridge-activity.css';

const BridgeActivity = lazy(() => import('./BridgeActivity'));
const open = () => navigate('/home/activities');

export default function BridgeEntry() {
  const entry = useRead(async signal => {
    try {
      const result = await request<{ activity: string; mode: string }>(
        'GET', '/api/voice/activities/bridge/rescue/entry', { signal, cache: 'no-store' },
      );
      return result.activity === 'bridge' && result.mode === 'rescue';
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      throw error;
    }
  }, []);
  if (entry.data === true) return <Suspense fallback={<EntryScreen note="Opening the command deck…" busy/>}>
    <BridgeActivity onExit={open} />
  </Suspense>;
  return <EntryScreen busy={entry.waiting} retry={entry.error?entry.retry:undefined}
    note={entry.waiting?'Checking rescue access…':entry.error?'Bridge could not reach Trycord.':'Bridge rescue is not available to this account.'}/>;
}

function EntryScreen({note,busy,retry}:{note:string;busy?:boolean;retry?:()=>void}) {
  return <AetherGameStage title="Bridge startup" className="tc-bridge tc-bridge-stage" screen={
    <div className="tc-bridge-menu"><section className="tc-bridge-brief" aria-busy={busy}>
      <p className="tc-bridge-eyebrow">TSV Wayfarer</p><h2>Bridge</h2><p role="status">{note}</p>
      <div className="tc-bridge-menu-actions">
        {retry?<button type="button" onClick={retry}>Retry connection</button>:null}
        <button type="button" onClick={open}>Return to Trycord</button>
      </div>
    </section></div>
  }/>;
}
