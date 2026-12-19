import { lazy, Suspense } from 'react';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { workshopBlueprintKey } from './velocityWorkshopStorage';
import { navigate } from '../../platform/router';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

const VelocityActivity = lazy(() => import('./VelocityActivity'));
const VelocityBuilder = lazy(() => import('./VelocityBuilder'));
const open = () => navigate('/home/activities');

export default function VelocityEntry({workshop=false}:{workshop?:boolean}) {
  const viewer = useStore(session).user?.id;
  const blueprintKey = workshop && viewer ? workshopBlueprintKey(backendUrl(), viewer) : undefined;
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
  if (entry.data === true && workshop)
    return <Suspense fallback={<LoadState waiting="Opening Modular Lab…" />}><VelocityBuilder key={blueprintKey} blueprintKey={blueprintKey} onExit={open} /></Suspense>;
  if (entry.data === true) return <Suspense fallback={<LoadState waiting="Opening Velocity…" />}>
      <VelocityActivity onExit={open} />
    </Suspense>
  ;
  return <Page group="Activities" title={workshop?"Velocity Workshop":"Velocity"} summary={workshop?"Desktop workshop preview":"Solo circuit race"}>
    <LoadState waiting={entry.waiting && 'Checking Velocity availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? 'Velocity is not available to this account on this instance.' : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
