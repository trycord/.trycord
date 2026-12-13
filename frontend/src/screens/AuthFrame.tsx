import { useState, type ReactNode } from 'react';
import { Link } from '../ui/Link';
import mark from '../../assets/trycord-assets/app/favicon.svg?inline';
import './auth-frame.css';

export function AuthFrame({ title, summary, children, foot }: {
  title: string; summary: string; children: ReactNode; foot?: ReactNode;
}) {
  const [orbitPaused, setOrbitPaused] = useState(false);
  return <main className="tc-auth">
    <div className="tc-auth-shell">
      <Link to="/" className="tc-auth-brand" aria-label="Trycord home">
        <img src={mark} alt="" width="24" height="24" />
        <span>Trycord</span>
      </Link>
      <aside className="tc-auth-scene" aria-label="About Trycord">
        <div className="tc-auth-orbit" aria-hidden="true" data-paused={orbitPaused}>
          <div className="tc-auth-orbit-track tc-auth-orbit-outer"><span className="tc-auth-orbit-node tc-auth-orbit-node-first" /></div>
          <div className="tc-auth-orbit-track tc-auth-orbit-inner"><span className="tc-auth-orbit-node tc-auth-orbit-node-last" /></div>
          <div className="tc-auth-orbit-mark"><img src={mark} alt="" width="72" height="72" /></div>
        </div>
        <button type="button" className="tc-auth-orbit-toggle" onClick={() => setOrbitPaused(paused => !paused)}>
          {orbitPaused ? 'Resume animation' : 'Pause animation'}
        </button>
        <div className="tc-auth-scene-copy">
          <span>Make yourself at home</span>
          <p>Your people.<br />Your place.</p>
          <small>Open-source communication you can host yourself.</small>
        </div>
      </aside>
      <section className="tc-auth-panel" aria-labelledby="tc-auth-title">
        <header className="tc-auth-intro">
          <h1 id="tc-auth-title">{title}</h1>
          <p>{summary}</p>
        </header>
        {children}
        {foot ? <div className="tc-auth-next">{foot}</div> : null}
      </section>
      <nav className="tc-auth-help" aria-label="Help and community">
        <Link to="/discover">Discover</Link>
        <Link to="/status">Service status</Link>
        <Link to="/support">Support</Link>
      </nav>
    </div>
  </main>;
}
