import ActivityDisplayFrame from './ActivityDisplayFrame';
import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { navigate } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

const Campaign = lazy(() => import('./ContainmentActivity'));
const open = () => navigate('/home/activities');

export default function ContainmentEntry() {
  const who = useStore(session).user?.id;
  const instance = backendUrl();
  const scope = who && `trycord.containment.save.1:${encodeURIComponent(instance)}:${encodeURIComponent(who)}`;
  return <ScopedEntry key={scope} saveKey={scope} />;
}

function ScopedEntry({ saveKey }: { saveKey?: string }) {
  const entry = useRead(async signal => {
    try {
      const result = await request<{ activity: string; mode: string }>(
        'GET', '/api/voice/activities/containment/scenario/entry', { signal, cache: 'no-store' },
      );
      return result.activity === 'containment' && result.mode === 'scenario';
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      throw error;
    }
  }, [saveKey]);
  if (entry.data === true && saveKey) return <ActivityDisplayFrame title="Containment">
    <Suspense fallback={<LoadState waiting="Opening Containment…" />}>
      <Campaign key={saveKey} saveKey={saveKey} onExit={open} />
    </Suspense>
  </ActivityDisplayFrame>;
  return <Page group="Activities" title="Containment" summary="Solo scenario">
    <LoadState waiting={entry.waiting && 'Checking Containment availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? 'Containment is not available to this account on this instance.' : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
