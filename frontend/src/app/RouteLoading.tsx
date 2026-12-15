import RelayLoading from '../features/activities/RelayLoading';
import { usePathname } from '../platform/router';

const labels = {
  relay: 'Opening Relay',
  home: 'Loading your workspace',
  auth: 'Loading account access',
  chat: 'Loading conversation',
  inbox: 'Loading direct messages',
  settings: 'Loading settings',
  workspace: 'Loading workspace content',
  admin: 'Loading administration',
  profile: 'Loading profile',
  directory: 'Loading page',
} as const;

export type LoadingView = keyof typeof labels;

export function loadingView(pathname: string): LoadingView {
  if (/^\/(?:home\/relay|server\/[^/]+\/channel\/[^/]+\/relay\/[^/]+)\/?$/.test(pathname)) return 'relay';
  if (/^\/(?:login|register|forgot|reset-password|verify-email)(?:\/|$)/.test(pathname)) return 'auth';
  if (/^\/dms\/[^/]+\/?$|^\/server\/[^/]+\/channel\/[^/]+\/?$/.test(pathname)) return 'chat';
  if (/^\/(?:dms|friends)\/?$/.test(pathname)) return 'inbox';
  if (/^\/(?:settings|account)(?:\/|$)|^\/server\/[^/]+\/settings(?:\/|$)/.test(pathname)) return 'settings';
  if (/^\/admin(?:\/|$)/.test(pathname)) return 'admin';
  if (/^\/server\/[^/]+\/workspace(?:\/|$)/.test(pathname)) return 'workspace';
  if (/^\/users\/[^/]+\/?$|^\/you\/?$/.test(pathname)) return 'profile';
  if (/^\/(?:home)?\/?$/.test(pathname)) return 'home';
  return 'directory';
}

const widths = ['100%', '79%', '57%'];
function Bars({ count = 3 }: { count?: number }) {
  return <div className="tc-load-bars">{widths.slice(0, count).map(width => <i key={width} style={{ width }} />)}</div>;
}
function Rows({ messages = false }: { messages?: boolean }) {
  return <div className={messages ? 'tc-load-rows tc-load-message-rows' : 'tc-load-rows'}>
    {[0, 1, 2, 3].map(row => <div className="tc-load-row" key={row}>
      <i className="tc-load-avatar" /><Bars count={row % 2 ? 2 : 3} />
    </div>)}
  </div>;
}

const dmBubbleWidths = ['61%', '44%', '74%', '56%', '48%', '65%'];
function DmMessageShapes() {
  return <>
    <Rows messages />
    <div className="tc-load-dm-bubbles">
      {dmBubbleWidths.map((width, row) => <div key={width} className="tc-load-dm-row"
        data-side={row % 2 ? 'own' : 'peer'}>
        {row % 2 === 0 && <i className="tc-load-avatar" />}
        <div className="tc-load-dm-bubble" style={{ width }}><Bars count={row === 0 || row === 2 || row === 5 ? 2 : 1} /></div>
      </div>)}
    </div>
  </>;
}

export function DmHistoryLoading() {
  return <div className="tc-load-dm-history">
    <span className="tc-load-status" role="status">Reading the conversation…</span>
    <div className="tc-load-dm-history-shapes" aria-hidden="true"><DmMessageShapes /></div>
  </div>;
}

export function RouteLoading({ pathname, view, frame = false }: { pathname: string; view?: LoadingView; frame?: boolean }) {
  const shape = view ?? loadingView(pathname);
  if (shape === 'relay') return <RelayLoading stage="launch" frame={frame} />;
  const direct = shape === 'chat' && /^\/dms\//.test(pathname);
  return <section className={'tc-route-loading' + (frame ? ' tc-route-loading--frame' : '')}
    data-loading-view={shape} data-loading-direct={direct ? 'true' : undefined}>
    <span className="tc-load-status" role="status">{labels[shape]}</span>
    <div className="tc-load-layout" aria-hidden="true">
      {frame && shape !== 'auth' ? <div className="tc-load-rail"><i /><i /><i /><i /></div> : null}
      <div className="tc-load-pane">
        <header className="tc-load-heading"><i className="tc-load-avatar" /><Bars count={2} /></header>
        {shape === 'chat' ? <>{direct ? <div className="tc-load-dm-history-shapes"><DmMessageShapes /></div> : <Rows messages />}<div className="tc-load-compose"><i /><i /></div></>
          : shape === 'inbox' ? <Rows />
          : shape === 'auth' ? <div className="tc-load-auth"><i /><i /><i /></div>
          : shape === 'profile' ? <><div className="tc-load-cover" /><Rows /></>
          : <div className="tc-load-cards">{[0, 1, 2].map(card => <div key={card}><Bars /></div>)}</div>}
      </div>
    </div>
  </section>;
}

export function AppRouteLoading() {
  const pathname = usePathname();
  return <RouteLoading pathname={pathname} frame />;
}
