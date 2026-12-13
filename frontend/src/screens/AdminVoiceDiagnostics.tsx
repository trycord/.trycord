import { useEffect, useRef, useState } from 'react';
import { request } from '../platform/api';
import { Button, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';

const path = '/api/voice/providers';
const providers = { mesh: 'Self-hosted mesh', cloudflare: 'Cloudflare Realtime', sfu: 'Third-party SFU' } as const;
type Provider = keyof typeof providers;
type Check = { ok: boolean; degraded?: boolean; detail?: string; missing?: string[] };
type ProviderResult = { id: string; state: string; inForce?: boolean; missing?: string[]; check?: Check | null };
type Report = { providers?: ProviderResult[]; stack?: { running?: boolean; managed?: string; listenHost?: string;
  listenPort?: number; advertised?: string; relayPorts?: { from: number; to: number }; secretSet?: boolean }; maxParticipants?: number };
const states: Record<string, string> = { disabled: 'Voice off', configured: 'Configured', failed: 'Missing configuration', degraded: 'Needs attention', active: 'Answered' };

function loopback(host: string) {
  return host === 'localhost' || host === '[::1]' || /^127\.(?:\d{1,3}\.){2}\d{1,3}$/.test(host);
}

export function AdminVoiceDiagnostics({ publishing }: { publishing: boolean }) {
  const [report, setReport] = useState<Report | null>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [checks, setChecks] = useState<Partial<Record<Provider, Check>>>({});
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'load' | 'check' | 'ticket' | null>(null);
  const [link, setLink] = useState<{ href: string; expires: number } | null>(null);
  const serial = useRef(false);
  const onLoopback = loopback(globalThis.location?.hostname || '');

  useEffect(() => {
    if (!link) return;
    const timeout = setTimeout(() => setLink(null), Math.max(0, link.expires - Date.now()));
    return () => clearTimeout(timeout);
  }, [link]);

  async function load() {
    if (serial.current || publishing) return;
    serial.current = true; setPhase('load'); setError('');
    try {
      const result = await request<Report>('GET', path);
      if (!Array.isArray(result?.providers)) throw new Error('Invalid response');
      setReport(result); setChecks({});
    } catch { setError('Could not load the saved provider diagnostics. Try again.'); }
    finally { serial.current = false; setPhase(null); }
  }

  async function check(id: Provider) {
    if (serial.current || publishing) return;
    serial.current = true; setPhase('check'); setError('');
    try {
      const result = await request<Check>('POST', path + '/' + encodeURIComponent(id) + '/check', { body: {} });
      if (typeof result?.ok !== 'boolean') throw new Error('Invalid response');
      setChecks(previous => ({ ...previous, [id]: result }));
      setProvider(null);
    } catch { setError('The provider check did not return a result.'); }
    finally { serial.current = false; setPhase(null); }
  }

  async function localConsole() {
    if (serial.current || !onLoopback || publishing) return;
    serial.current = true; setPhase('ticket'); setError(''); setLink(null);
    try {
      const result = await request<{ url: string; expiresIn: number }>('POST', '/api/admin/voice/settings/local-ticket', { body: {} });
      const url = new URL(result.url);
      if (url.protocol !== 'http:' || !loopback(url.hostname) || url.username || url.password
        || url.pathname !== '/' || url.hash || [...url.searchParams.keys()].join() !== 'ticket'
        || !url.searchParams.get('ticket') || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0) throw new Error('Invalid local console address');
      setLink({ href: url.href, expires: Date.now() + Math.min(result.expiresIn, 300) * 1000 });
    } catch { setError('A verified loopback link could not be created for the local console.'); }
    finally { serial.current = false; setPhase(null); }
  }

  return <details className="ops-section av-diagnostics">
    <summary>Provider diagnostics and local relay console</summary>
    <p className="ops-section-subtitle">Diagnostics use saved settings. Loading the report may refresh the active provider’s check. A response here does not prove a client can carry media.</p>
    {publishing ? <p className="tp-meta">Save or discard settings before running diagnostics.</p> : null}
    <div className="av-diagnostic-actions">
      <Button tone="quiet" disabled={!!phase || publishing} onClick={() => void load()}>{phase === 'load' ? 'Loading…' : report ? 'Refresh diagnostics' : 'Load diagnostics'}</Button>
      <Button tone="quiet" disabled={!onLoopback || !!phase || publishing} onClick={() => void localConsole()}>
        {phase === 'ticket' ? 'Preparing link…' : 'Prepare local console link'}
      </Button>
    </div>
    {!onLoopback ? <p className="tp-meta">The relay’s local console is available only through loopback. Open this admin page on the host or through a loopback tunnel.</p> : null}
    {link ? <a href={link.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open local voice console (one use)</a> : null}
    {error && !provider ? <Notice tone="bad">{error}</Notice> : null}
    {report?.stack ? <dl className="ops-band av-stack" aria-label="Relay process">
      <div><dt>Relay</dt><dd>{report.stack.running ? 'Listening' : 'Not listening'}{report.stack.managed ? ' · ' + report.stack.managed : ''}</dd></div>
      <div><dt>UDP listener</dt><dd>{report.stack.listenHost || 'Not reported'}{report.stack.listenPort ? ' · Port ' + report.stack.listenPort : ''}</dd></div>
      <div><dt>Published address</dt><dd>{report.stack.advertised || 'Not reported'}</dd></div>
      {report.stack.relayPorts ? <div><dt>UDP allocation ports</dt><dd>{report.stack.relayPorts.from}–{report.stack.relayPorts.to}</dd></div> : null}
      {typeof report.stack.secretSet === 'boolean' ? <div><dt>Deployment relay secret</dt><dd>{report.stack.secretSet ? 'Set in environment' : 'Not set in environment'}</dd></div> : null}
      {typeof report.maxParticipants === 'number' ? <div><dt>Participant limit</dt><dd>{report.maxParticipants}</dd></div> : null}
    </dl> : null}
    {report?.providers?.map(row => {
      if (!Object.hasOwn(providers, row.id)) return null;
      const id = row.id as Provider;
      const result = checks[id] ?? row.check;
      return <div key={id} className="av-diagnostic-row">
        <div><strong>{providers[id]}</strong>
          <p className="tp-meta">{checks[id] ? checks[id]?.ok && !checks[id]?.degraded ? 'Answered' : 'Needs attention'
            : states[row.state] || 'Unknown'}{row.inForce ? ' · Active provider' : ''}</p>
          {(result?.missing || row.missing || []).map((problem, index) => <p className="tp-meta" key={index}>{problem}</p>)}
          {result?.detail ? <p className="tp-meta" role="status">{result.detail}</p> : null}
        </div>
        <Button tone="quiet" disabled={!!phase || publishing} onClick={() => { setError(''); setProvider(id); }}>
          Test {providers[id]}
        </Button>
      </div>;
    })}
    {provider ? <Dialog open title={'Test ' + providers[provider] + '?'}
      description="The server will contact the provider or relay using its saved configuration. This can open a test session; it does not place a call."
      onClose={() => { if (!serial.current) { setProvider(null); setError(''); } }} actions={<>
        <Button tone="quiet" disabled={!!phase} onClick={() => { setProvider(null); setError(''); }}>Cancel</Button>
        <Button disabled={!!phase || publishing} onClick={() => void check(provider)}>{phase === 'check' ? 'Checking…' : 'Run provider check'}</Button>
      </>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </details>;
}
