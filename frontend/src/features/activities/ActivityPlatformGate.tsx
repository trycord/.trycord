import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '../../ui/Link';
import { canLaunchOnInput, isMobileActivityDevice, isTouchOnly, type ActivityPlatform } from './activityCatalog';
import './activity-platform.css';

const coarsePrimary = '(pointer: coarse)';
const finePointer = '(any-pointer: fine)';
const readTouchOnly = () => {
  if(typeof window==='undefined')return false;
  const n=window.navigator;
  const hint=(n as Navigator & {userAgentData?:{mobile?:boolean}}).userAgentData?.mobile;
  return isMobileActivityDevice(n.userAgent,n.platform,n.maxTouchPoints??0,hint)||isTouchOnly(
    !!window.matchMedia?.(coarsePrimary).matches,
    !!window.matchMedia?.(finePointer).matches,
    n.maxTouchPoints??0,
  );
};

export function useTouchOnlyActivityInput() {
  const [touchOnly, setTouchOnly] = useState(readTouchOnly);
  useEffect(() => {
    const queries = [coarsePrimary, finePointer].map(query => window.matchMedia?.(query));
    const refresh = () => setTouchOnly(readTouchOnly());
    queries.forEach(query => query?.addEventListener?.('change', refresh));
    window.addEventListener('resize', refresh);
    refresh();
    return () => {
      queries.forEach(query => query?.removeEventListener?.('change', refresh));
      window.removeEventListener('resize', refresh);
    };
  }, []);
  return touchOnly;
}

export function ActivityPlatformGate({ title, platform, children }: {
  title: string; platform: ActivityPlatform; children: ReactNode;
}) {
  const touchOnly = useTouchOnlyActivityInput();
  // Do not unmount a live campaign or erase its unsaved state if a detachable
  // mouse disappears after launch. A new route mount will check again.
  const [allowed, setAllowed] = useState(() => canLaunchOnInput(platform, touchOnly));
  useEffect(() => {
    if (canLaunchOnInput(platform, touchOnly)) setAllowed(true);
  }, [platform, touchOnly]);
  if (allowed) return children;
  return <section aria-labelledby="activity-platform-heading" className="ef-activity-platform-gate">
    <p className="tb-kicker">Desktop Only</p>
    <h2 id="activity-platform-heading">{title} needs desktop controls</h2>
    <p>Open it on a desktop computer with a mouse or trackpad. Games labeled Mobile + Desktop work with touch.</p>
    <Link className="ui-button ui-button--primary" to="/home/activities">Back to game library</Link>
  </section>;
}
