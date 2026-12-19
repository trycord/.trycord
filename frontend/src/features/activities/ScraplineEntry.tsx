import { lazy,Suspense,useMemo } from 'react';
import { ApiError,request } from '../../platform/api';
import { backendUrl } from '../../platform/config';
import { navigate } from '../../platform/router';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { LoadState,Page,PageLink,useRead } from '../../screens/PageDirectory';

import { createScraplineBrowserStorage } from './scraplineHostStorage';

const Title=lazy(()=>import('./ScraplineTitle'));
const returnToActivities=()=>navigate('/home/activities');

export default function ScraplineEntry() {
  const account=useStore(session).user?.id;
  const storage=useMemo(()=>createScraplineBrowserStorage(window),[]);
  const entry=useRead(async signal=>{
    try{
      // The unreleased review shares the existing instance Activity switch.
      // No new capability is inferred from a missing response.
      const existing=await request<{activity:string;mode:string}>(
        'GET','/api/voice/activities/velocity/race/entry',{signal,cache:'no-store'},
      );
      return existing.activity==='velocity'&&existing.mode==='race';
    }catch(error){
      if(error instanceof ApiError&&[401,403,404].includes(error.status))return false;
      throw error;
    }
  },[]);
  const key=account?'trycord.scrapline.blueprint.1:'+encodeURIComponent(backendUrl())+':'+encodeURIComponent(account):undefined;
  if(entry.data===true)return <Suspense fallback={<LoadState waiting="Opening Scrapline…" />}>
    <Title key={key} blueprintKey={key} storage={storage} onExit={returnToActivities}/>
  </Suspense>;
  return <Page group="Activities" title="Scrapline" summary="Desktop-only workshop review">
    <LoadState waiting={entry.waiting&&'Checking availability…'} error={entry.error} retry={entry.retry}
      empty={entry.data===false?'Scrapline is unavailable on this instance.':undefined}/>
    <PageLink to="/home/activities">Return to Activities</PageLink>
  </Page>;
}
