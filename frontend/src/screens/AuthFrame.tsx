import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { request } from '../platform/api';
import { backendUrl } from '../platform/config';
import { storedAppearancePreset } from '../platform/appearancePreset';
import { applyTheme, storedTheme, type ThemeChoice } from '../platform/theme';
import { Link } from '../ui/Link';
import mark from '../../assets/trycord-assets/app/favicon.svg?inline';
import './auth-frame.css';

function instanceHost() {
  try { return new URL(backendUrl()).host; } catch { return ''; }
}

function ContinuumScene() {
  const visual = useRef<HTMLDivElement>(null);
  function depth(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || !visual.current || !window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches
      || document.documentElement.dataset.visualMotion === 'reduced') return;
    const rect = event.currentTarget.getBoundingClientRect();
    visual.current.style.setProperty('--auth-x', ((event.clientX - rect.x) / rect.width - .5) * 12 + 'px');
    visual.current.style.setProperty('--auth-y', ((event.clientY - rect.y) / rect.height - .5) * 12 + 'px');
  }
  function resetDepth() {
    visual.current?.style.removeProperty('--auth-x');
    visual.current?.style.removeProperty('--auth-y');
  }
  return <aside className="tc-auth-scene" aria-label="About Trycord" onPointerMove={depth} onPointerLeave={resetDepth}>
    <div className="tc-auth-scene-copy">
      <p className="tc-auth-kicker">Independent by design</p>
      <p>Your people.<br />Your place.</p>
      <small>Open-source communication you can host yourself.</small>
    </div>
    <div className="tc-auth-geometry" ref={visual} aria-hidden="true">
      <svg viewBox="0 0 640 410" fill="none" focusable="false" className="tc-auth-network">
        <defs>
          <linearGradient id="tc-auth-arc" x1="30" y1="83" x2="592" y2="340" gradientUnits="userSpaceOnUse">
            <stop stopColor="currentColor" stopOpacity=".05" />
            <stop offset=".43" stopColor="currentColor" stopOpacity=".65" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".1" />
          </linearGradient>
        </defs>
        <ellipse cx="314" cy="199" rx="291" ry="113" transform="rotate(-20 314 199)" stroke="url(#tc-auth-arc)" />
        <ellipse cx="309" cy="197" rx="250" ry="96" transform="rotate(22 309 197)" stroke="url(#tc-auth-arc)" />
        <path d="M37 307 196 260 316 144 509 114 598 177M126 94l70 166m120-116 56 182m0 0 160-53" stroke="url(#tc-auth-arc)" strokeDasharray="4 7" />
        <g fill="currentColor"><circle cx="126" cy="94" r="3" /><circle cx="196" cy="260" r="4" /><circle cx="316" cy="144" r="5" /><circle cx="509" cy="114" r="4" /><circle cx="598" cy="177" r="3" /><circle cx="372" cy="326" r="3" /></g>
      </svg>
      <span className="tc-auth-node tc-auth-node-primary"><img src={mark} alt="" width="47" height="47" /></span>
      <div className="tc-auth-fragment" />
    </div>
    <div className="tc-auth-scene-end"><span>Trycord</span><span>Open source · Self-hostable</span></div>
  </aside>;
}

function AuthAppearance() {
  const [choice, setChoice] = useState(storedTheme);
  if (storedAppearancePreset() !== 'ember') return null;
  return <label className="tc-auth-theme">Appearance
    <select value={choice} onChange={(event) => {
      const next = event.target.value as ThemeChoice;
      setChoice(next);
      applyTheme(next, document.documentElement, window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false);
    }}>
      <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
    </select>
  </label>;
}

export function AuthFrame({ title, summary, children, foot, tools, phase = 'account' }: {
  title: string; summary: string; children: ReactNode; foot?: ReactNode; tools?: ReactNode; phase?: string;
}) {
  const [instanceName, setInstanceName] = useState('');
  const host = instanceHost();
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => request<{ name?: unknown }>('GET', '/api/instance', { auth: false, signal: controller.signal, timeoutMs: 3500 }))
      .then(({ name }) => {
        if (!controller.signal.aborted && typeof name === 'string') setInstanceName(name.trim().slice(0, 100));
      }).catch(() => { /* An unreachable live name never blocks the form. */ });
    return () => controller.abort();
  }, [host]);

  return <main className="tc-auth">
    <div className="tc-auth-shell">
      <div className="tc-auth-chrome">
        <Link to="/" className="tc-auth-brand" aria-label="Trycord home">
          <img src={mark} alt="" width="27" height="27" /><span>Trycord</span>
        </Link>
        <AuthAppearance />
      </div>
      <ContinuumScene />
      <section className="tc-auth-panel" aria-labelledby="tc-auth-title">
        <div className="tc-auth-instance">
          <span className="tc-auth-instance-dot" aria-hidden="true" />
          <span><strong>{instanceName || 'Trycord instance'}</strong>{host ? <small>{host}</small> : null}</span>
        </div>
        <div className="tc-auth-phase" key={phase}>
          <header className="tc-auth-intro">
            <h1 id="tc-auth-title">{title}</h1>
            <p>{summary}</p>
          </header>
          {tools}
          {children}
          {foot ? <div className="tc-auth-next">{foot}</div> : null}
        </div>
      </section>
      <nav className="tc-auth-help" aria-label="Help and community">
        <Link to="/discover">Discover</Link>
        <Link to="/status">Service status</Link>
        <Link to="/support">Support</Link>
      </nav>
    </div>
  </main>;
}
