import { useEffect, useState } from 'react';
import { LiveAnnouncements } from '../features/account-surfaces/Announcements';
import { request, type SessionUser } from '../platform/api';
import { openRelayWindow, quickPlayPath } from '../features/activities/relayWindow';
import { routeHref } from '../platform/router';
import { communityRoute } from '../platform/pagesApi';
import { loadPlaces, places } from '../platform/places';
import { useStore } from '../platform/useStore';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import './home.css';

export function Home({ user }: { user: SessionUser | null }) {
  const { servers, status, error } = useStore(places);
  useEffect(() => { void loadPlaces(); }, []);

  const [quick,setQuick]=useState(false);
  useEffect(()=>{
    if(!user?.id)return;
    const abort=new AbortController();
    void request<{relayQuickPlay?:boolean}>('GET','/api/voice/activities',{signal:abort.signal,cache:'no-store'})
      .then(result=>{if(!abort.signal.aborted)setQuick(result.relayQuickPlay===true);}).catch(()=>{});
    return ()=>abort.abort();
  },[user?.id]);
  const joined = servers.length > 0;
  const name = user?.displayName || user?.username;
  return <section className="tb-page thome" aria-labelledby="thome-title">
    <header className="tb-page-head">
      <div>
        <p className="tb-kicker">Home</p>
        <h1 className="tb-title" id="thome-title">{name ? 'Welcome, ' + name : 'Welcome to Trycord'}</h1>
        <p className="tb-lede">Open a conversation or jump into a community.</p>
      </div>
    </header>

    <nav className="thome-doors" aria-label="Get around Trycord">
      <Link to="/dms" className="thome-door" aria-label="Direct messages" aria-describedby="thome-dm-hint">
        <span className="thome-door-mark"><Icon name="message" size={19} /></span>
        <span><strong>Direct messages</strong><small id="thome-dm-hint">Open a private or group chat.</small></span>
        <Icon name="chevron-right" size={16} />
      </Link>
      <Link to={joined ? '/communities' : '/discover'} className="thome-door"
        aria-label={joined ? 'My communities' : 'Find communities'} aria-describedby="thome-communities-hint">
        <span className="thome-door-mark"><Icon name={joined ? 'layers' : 'compass'} size={19} /></span>
        <span><strong>{joined ? 'My communities' : 'Find communities'}</strong>
          <small id="thome-communities-hint">{joined ? 'See the communities you’ve joined.' : 'Browse public communities you can join.'}</small></span>
        <Icon name="chevron-right" size={16} />
      </Link>
      {quick?<a href={routeHref(quickPlayPath)} target="_blank" rel="noopener noreferrer" className="thome-door"
        onClick={event=>{if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&openRelayWindow(quickPlayPath))event.preventDefault();}}>
        <span className="thome-door-mark"><Icon name="layers" size={19}/></span>
        <span><strong>Relay Quick Play</strong><small>Find a 1v1 opponent.</small></span><Icon name="chevron-right" size={16}/>
      </a>:null}
    </nav>

    <LiveAnnouncements />
    <Card title="Your communities">
      {status === 'failed' ? <div className="tb-stack">
        <Notice tone="bad">{error || 'Your communities could not load.'}</Notice>
        <div><Button tone="quiet" onClick={() => void loadPlaces(true)}>Retry communities</Button></div>
      </div> : joined ? <ul className="tb-list thome-communities">
        {servers.map(server => <li key={server.id}>
          <Link className="tb-list-row thome-community" to={communityRoute(server.id)} aria-label={server.name || 'Unnamed community'}
            aria-describedby={typeof server.member_count === 'number' ? 'thome-members-' + encodeURIComponent(server.id) : undefined}>
            <span className="tb-server-glyph" aria-hidden="true">{Array.from(server.name?.trim() || '?')[0]?.toUpperCase()}</span>
            <span className="tb-list-main"><span className="tb-list-title">{server.name || 'Unnamed community'}</span>
              {typeof server.member_count === 'number' ? <span className="tb-list-sub" id={'thome-members-' + encodeURIComponent(server.id)}>
                {server.member_count} {server.member_count === 1 ? 'member' : 'members'}
              </span> : null}
            </span>
            <Icon name="chevron-right" size={16} />
          </Link>
        </li>)}
      </ul> : status === 'ready' ? <div className="tb-stack">
        <p className="tb-muted">You haven’t joined a community yet. If someone sent you an invite, open the link they shared. You can also start a private community of your own.</p>
        <div><Link to="/servers/new" className="ui-button ui-button--quiet">Create a community</Link></div>
      </div> : <p className="tb-muted" role="status">Loading your communities…</p>}
    </Card>
  </section>;
}
