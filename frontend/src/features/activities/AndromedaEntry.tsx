import { lazy, Suspense } from 'react';
import ActivityDisplayFrame from './ActivityDisplayFrame';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { navigate } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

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
  if (entry.data === true && saveKey) return <Suspense fallback={<LoadState waiting="Opening Andromeda…" />}>
    <ActivityDisplayFrame title="Andromeda"><Campaign key={saveKey} saveKey={saveKey} onExit={open} /></ActivityDisplayFrame>
  </Suspense>;
  return <Page group="Activities" title="Andromeda" summary="Solo campaign">
    <LoadState waiting={entry.waiting && 'Checking Andromeda availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? 'Andromeda is not available to this account on this instance.' : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
