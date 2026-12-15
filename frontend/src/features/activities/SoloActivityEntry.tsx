import ActivityDisplayFrame from './ActivityDisplayFrame';
import { Suspense, type LazyExoticComponent, type ComponentType } from 'react';
import { ApiError, request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { navigate } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { LoadState, Page, PageLink, useRead } from '../../screens/PageDirectory';

const open = () => navigate('/home/activities');

type Config = {id:string; mode:string; title:string; summary:string;
  Game:LazyExoticComponent<ComponentType<{saveKey:string;onExit:()=>void}>>};

export default function SoloActivityEntry({config}:{config:Config}) {
  const who = useStore(session).user?.id;
  const instance = backendUrl();
  const scope = who && `trycord.${config.id}.save.1:${encodeURIComponent(instance)}:${encodeURIComponent(who)}`;
  return <ScopedEntry key={scope} saveKey={scope} config={config} />;
}

function ScopedEntry({ saveKey, config }: { saveKey?: string; config:Config }) {
  const {id,mode,title,summary,Game}=config;
  const entry = useRead(async signal => {
    try {
      const result = await request<{ activity: string; mode: string }>(
        'GET', `/api/voice/activities/${id}/${mode}/entry`, { signal, cache: 'no-store' },
      );
      return result.activity === id && result.mode === mode;
    } catch (error) {
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return false;
      throw error;
    }
  }, [id,mode,saveKey]);
  if (entry.data === true && saveKey) return <ActivityDisplayFrame title={title}>
    <Suspense fallback={<LoadState waiting={`Opening ${title}…`} />}>
      <Game key={saveKey} saveKey={saveKey} onExit={open} />
    </Suspense>
  </ActivityDisplayFrame>;
  return <Page group="Activities" title={title} summary={summary}>
    <LoadState waiting={entry.waiting && `Checking ${title} availability…`} error={entry.error} retry={entry.retry}
      empty={entry.data === false ? `${title} is not available to this account on this instance.` : undefined} />
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
