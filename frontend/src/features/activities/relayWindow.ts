import { routeHref } from '../../platform/router';

export const quickPlayPath='/home/relay';
export function channelRelayPath(server:string,channel:string,mode:'practice'|'versus'|'main') {
  return '/server/'+encodeURIComponent(server)+'/channel/'+encodeURIComponent(channel)+'/relay/'+mode;
}

export function openRelayWindow(path:string) {
  const target=new URL(routeHref(path),location.href);
  if(target.origin!==location.origin)return false;
  target.searchParams.set('popout','1');
  const popup=window.open('about:blank','_blank','popup,width=1080,height=780,resizable=yes,scrollbars=yes');
  if(!popup)return false;
  try {
    popup.opener=null;
    popup.location.replace(target.href);
    return true;
  } catch {
    popup.close();
    return false;
  }
}
