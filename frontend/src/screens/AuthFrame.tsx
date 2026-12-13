import type { ReactNode } from 'react';
import { Link } from '../ui/Link';
import mark from '../../assets/trycord-assets/app/favicon.svg';
import './auth-frame.css';

export function AuthFrame({ title, summary, children, foot }: {
  title: string; summary: string; children: ReactNode; foot?: ReactNode;
}) {
  return <main className="tc-auth">
    <div className="tc-auth-shell">
      <Link to="/" className="tc-auth-brand" aria-label="Trycord home">
        <img src={mark} alt="" width="24" height="24" />
        <span>Trycord</span>
      </Link>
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
