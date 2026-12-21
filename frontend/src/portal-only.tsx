import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { chooseHealthyBackend, loadStaticConfig } from './platform/config';
import { TWO_STEP_SETTINGS, usePathname } from './platform/router';
import { bootSession, session } from './platform/session';
import { useStore } from './platform/useStore';
import { SignIn } from './screens/SignIn';
import { DeveloperConsole } from './screens/DeveloperConsole';
import './styles/tokens.css';
import './styles/base.css';
import './styles/touch-inputs.css';
import './screens/portal-only.css';

function Portal() {
  const view = usePathname();
  const state = useStore(session);
  useEffect(() => {
    void loadStaticConfig().then(() => chooseHealthyBackend()).finally(() => bootSession());
  }, []);
  if (!view.startsWith('/portal')) { location.replace(location.href); return null; }
  const section = view.endsWith('/keys') ? 'keys' : view.endsWith('/webhooks') ? 'webhooks' : 'applications';
  if (state.status === 'signed-out' && !state.error) return <SignIn />;
  if (state.status === 'signed-in') return <DeveloperConsole key={section} section={section} />;
  return <main className="portal-access">
    <strong>Trycord</strong><h1>Developer Portal</h1>
    {state.status === 'loading' ? <p role="status">Connecting to Trycord…</p> :
      state.status === 'two-step-required' ? <a href={'/app' + TWO_STEP_SETTINGS}>Set up two-step verification</a> : <>
        <p>{state.error || 'Sign in to manage your applications and bots.'}</p>
        <a className="portal-continue" href={'/app/login?next=' + encodeURIComponent('/developers/console/' + section)}>Sign in to Trycord</a>
      </>}
    <a href="/developers/docs/">Read the docs</a>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Portal />);
