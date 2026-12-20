import { useEffect, useState } from 'react';
import { readToken } from '../../platform/token';

export default function ScraplinePlaytestAccess() {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const [canManage,setCanManage] = useState(false);
  const [tester,setTester] = useState('');
  useEffect(() => {
    const token = readToken();
    if (!token) return;
    const controller = new AbortController();
    void fetch('/api/playtest/scrapline/status', {
      headers:{Authorization:'Bearer '+token}, signal:controller.signal, cache:'no-store',
    }).then(async r => { if (r.ok) setCanManage((await r.json()).canManage === true); }).catch(() => {});
    return () => controller.abort();
  }, []);
  async function manage(method:'PUT'|'DELETE') {
    const token = readToken();
    if (!token || !tester.trim()) return;
    setBusy(true);
    try {
      const response = await fetch('/api/playtest/scrapline/testers/'+encodeURIComponent(tester.trim()), {
        method, headers:{Authorization:'Bearer '+token}, cache:'no-store',
      });
      setMessage(response.ok ? (method==='PUT'?'Tester access granted.':'Tester access revoked.')
        : 'Could not change access. Check the account ID and your platform permissions.');
    } catch { setMessage('Could not reach the playtest.'); }
    finally { setBusy(false); }
  }
  async function open() {
    const token = readToken();
    if (!token) { setMessage('Sign in to Trycord first.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/playtest/scrapline/session', {
        method:'POST', headers:{Authorization:'Bearer '+token},
        credentials:'same-origin', cache:'no-store',
      });
      if (response.status===403) { setMessage('A platform administrator must grant you the Tester role.'); return; }
      if (!response.ok) { setMessage('This instance does not have a playtest available.'); return; }
      location.assign('/playtest/scrapline/home/scrapline');
    } catch { setMessage('Could not reach the playtest.'); }
    finally { setBusy(false); }
  }
  return <section><h1>Scrapline Playtest</h1>
    <p>Private desktop preview for platform administrators and invited testers.</p>
    <button type="button" disabled={busy} onClick={() => void open()}>Open playtest</button>
    {canManage && <fieldset><legend>Manage Tester access</legend>
      <label>Trycord account ID <input value={tester} onChange={event => setTester(event.target.value)} maxLength={64} /></label>
      <button type="button" disabled={busy || !tester.trim()} onClick={() => void manage('PUT')}>Grant Tester</button>
      <button type="button" disabled={busy || !tester.trim()} onClick={() => void manage('DELETE')}>Revoke Tester</button>
    </fieldset>}
    <p role="status">{message}</p>
  </section>;
}
