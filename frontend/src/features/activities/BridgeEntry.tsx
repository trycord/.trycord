import ActivityDisplayFrame from './ActivityDisplayFrame';
import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { navigate } from '../../platform/router';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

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
  if (entry.data === true) return <ActivityDisplayFrame title="Bridge">
    <Suspense fallback={<LoadState waiting="Opening Bridge…" />}>
      <BridgeActivity onExit={open} />
    </Suspense>
  </ActivityDisplayFrame>;
  return <Page group="Activities" title="Bridge" summary="Solo rescue mission">
    <LoadState waiting={entry.waiting && 'Checking Bridge availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? 'Bridge is not available to this account on this instance.' : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
