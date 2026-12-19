import { scraplinePath, scraplinePreview, velocityWorkshopPath } from './activityCatalog';

/** A first-party navigation link, not an external provider credential flow. */
export const scraplineSignInHref='/login?next='+encodeURIComponent(scraplinePath);
export function scraplineAuthRoute(path:string|null|undefined,enabled=scraplinePreview){
  return enabled&&(path===scraplinePath||path==='/home/velocity'||path===velocityWorkshopPath);
}

/** Only an unambiguous exact local game path can elect the game continuation. */
export function scraplineSignInReturn(search:string,enabled=scraplinePreview):string|null{
  const values=new URLSearchParams(search).getAll('next');
  return enabled&&values.length===1&&values[0]===scraplinePath?scraplinePath:null;
}
