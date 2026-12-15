import ActivityDisplayFrame from './ActivityDisplayFrame';
import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { navigate } from '../../platform/router';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

const VelocityActivity = lazy(() => import('./VelocityActivity'));
const open = () => navigate('/home/activities');

export default function VelocityEntry() {
  const entry = useRead(async signal => {
    try {
      const result = await request<{ activity: string; mode: string }>(
        'GET', '/api/voice/activities/velocity/race/entry', { signal, cache: 'no-store' },
      );
      return result.activity === 'velocity' && result.mode === 'race';
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      throw error;
    }
  }, []);
  if (entry.data === true) return <ActivityDisplayFrame title="Velocity">
    <Suspense fallback={<LoadState waiting="Opening Velocity…" />}>
      <VelocityActivity onExit={open} />
    </Suspense>
  </ActivityDisplayFrame>;
  return <Page group="Activities" title="Velocity" summary="Solo circuit race">
    <LoadState waiting={entry.waiting && 'Checking Velocity availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? 'Velocity is not available to this account on this instance.' : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
