import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, request } from '../../platform/api';
import { readToken } from '../../platform/token';
import { actionInAppealFragment, SUPPORT_SECTIONS, supportReturnPath } from '../../platform/supportLinks';
import { Link } from '../../ui/Link';
import { Button, Card, Notice } from '../../ui/primitives';
import './support-desk.css';

const categories = { safety: 'Safety concern', privacy: 'Privacy concern', account: 'Account help', other: 'Something else' };
const states = { OPEN: 'Open', UNDER_REVIEW: 'In review', WAITING_FOR_YOU: 'Waiting for requester', RESOLVED: 'Resolved' };
type Status = keyof typeof states;
type Ticket = {
  id: string; category: keyof typeof categories; subject: string; status: Status; revision: number;
  requesterId?: string; createdAt: string; updatedAt: string;
};
type Detail = Ticket & { entries: { revision: number; author: 'requester' | 'staff'; body: string; status?: Status; createdAt: string }[] };
type Eligible = { actionId: string; actionType: string; reason?: string; serverName?: string; appeal?: { status: string } };
type Appeal = { id: string; actionType: string; status: string; decisionNote?: string; serverName?: string };
const appealStatus: Record<string, string> = { OPEN: 'Open', UNDER_REVIEW: 'In review', APPROVED: 'Approved', DENIED: 'Denied' };
const date = (value: string) => new Date(value).toLocaleString();
const words = (value: string) => value.toLowerCase().replaceAll('_', ' ');
// An explicit path is required because the deployed SPA sets <base href="/app/">.
const sectionHref = (id: string) => location.pathname + location.search + '#' + id;
const errorLabel = (error: unknown) => error instanceof ApiError ? error.message : 'Something went wrong. Try again.';

function ErrorSummary({ error }: { error: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) box.current?.focus();
  }, [error]);
  return error ? <div ref={box} tabIndex={-1} className="tc-support-error" role="alert">
    <strong>There’s a problem</strong><p>{error}</p>
  </div> : null;
}

function SupportHeading() {
  return <header className="tc-support-head">
    <p className="tc-support-kicker">Trust &amp; Safety</p>
    <h1>Instance support</h1>
    <p>Get private help with this instance, or ask Trust &amp; Safety to review a moderation decision.</p>
  </header>;
}

export function SupportDesk() {
  const [prefill] = useState(() => actionInAppealFragment(globalThis.location?.hash || ''));
  const [access, setAccess] = useState<'session' | 'guest'>(() => readToken() ? 'session' : 'guest');
  const desk = useRef<HTMLElement>(null);

  useEffect(() => {
    if (prefill && actionInAppealFragment(location.hash) === prefill) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    const focusSection = () => {
      const id = location.hash.slice(1);
      const target = SUPPORT_SECTIONS.some(section => section === id) ? document.getElementById(id) : null;
      if (target && desk.current?.contains(target)) {
        target.focus({ preventScroll: true });
        target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      }
    };
    if (prefill) {
      const target = document.getElementById('support-appeal-new');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    } else focusSection();
    window.addEventListener('hashchange', focusSection);
    return () => window.removeEventListener('hashchange', focusSection);
  }, [prefill]);
  return <section ref={desk} className="tc-support-desk" aria-label="Instance support">
    <SupportHeading />
    <nav className="tc-support-choices" aria-label="Support destinations">
      <a href={sectionHref('support-tickets')} aria-label="Support tickets" aria-describedby="support-tickets-help"><strong>Support tickets</strong><span id="support-tickets-help">Account help, privacy and safety concerns</span></a>
      <a href={sectionHref('support-appeals')} aria-label="Moderation appeals" aria-describedby="support-appeals-help"><strong>Moderation appeals</strong><span id="support-appeals-help">Warnings, suspensions, bans and other decisions</span></a>
    </nav>
    <div className="tc-support-sections">
      <section id="support-tickets" tabIndex={-1} className="tc-support-section" aria-label="Support tickets">
        <header className="tc-support-section-head"><h2>Support tickets</h2><p>Private conversations with this instance’s staff.</p></header>
        {access === 'session'
          ? <Tickets onAccessLost={() => setAccess('guest')} />
          : <div id="support-ticket-new" tabIndex={-1} className="tc-support-anchor"><Card title="Private support tickets">
            <p>Sign in on this instance to create a ticket, read replies, or check its status.</p>
            <Link className="ui-button ui-button--quiet" to={'/login?next=' + encodeURIComponent(supportReturnPath('/support/tickets', location.hash) || '/support/tickets')}>Sign in to Trycord</Link>
          </Card><div id="support-ticket-history" tabIndex={-1} className="tc-support-anchor tc-support-guest-note"><p>Sign in to see your ticket history.</p></div></div>}
      </section>
      <section id="support-appeals" tabIndex={-1} className="tc-support-section" aria-label="Moderation appeals">
        <header className="tc-support-section-head"><h2>Moderation appeals</h2><p>Request a review of a moderation decision separately from support tickets.</p></header>
        <Appeals key={access} signedIn={access === 'session'} prefill={prefill} />
      </section>
    </div>
  </section>;
}

export function StaffSupportDesk({ canWrite }: { canWrite: boolean }) {
  return <section className="tc-support-desk tc-support-staff" aria-label="Trust & Safety tickets">
    <div className="tc-support-staff-route">
      <p><strong>Support tickets</strong> are private requests. Review warnings, suspensions, bans and other moderation decisions in <strong>Appeals</strong> instead.</p>
      <Link className="ui-button ui-button--quiet" to="/admin/appeals">Open Appeals queue</Link>
    </div>
    <Tickets staff canWrite={canWrite} />
  </section>;
}

function Tickets({ staff = false, canWrite = true, onAccessLost }: {
  staff?: boolean; canWrite?: boolean; onAccessLost?: () => void;
}) {
  const root = staff ? '/api/support/staff/tickets' : '/api/support/tickets';
  const [items, setItems] = useState<Ticket[] | null>(null);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [category, setCategory] = useState<keyof typeof categories>('safety');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [status, setStatus] = useState<Status>('OPEN');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState<{ kind: 'new' | 'reply'; message: string }>();
  const thread = useRef<HTMLDivElement>(null);
  const focusThread = useRef(false);
  const [feedback, setFeedback] = useState('');
  const busy = useRef(false);
  const [pending, setPending] = useState(false);

  function fail(error: unknown) {
    if (!staff && error instanceof ApiError && (error.status === 401 || error.code === 'ACCOUNT_ENFORCED')) onAccessLost?.();
    else setError(errorLabel(error));
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(offset) });
    if (filter) params.set('status', filter);
    setItems(null);
    void request<Ticket[]>('GET', root + '?' + params, { signal: controller.signal }).then(list => {
      if (!controller.signal.aborted) setItems(list);
    }, error => {
      if (!controller.signal.aborted) fail(error);
    });
    return () => controller.abort();
  }, [root, filter, offset, reload]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    void request<Detail>('GET', root + '/' + encodeURIComponent(selectedId), { signal: controller.signal }).then(ticket => {
      if (!controller.signal.aborted) { setSelected(ticket); setStatus(ticket.status); }
    }, error => {
      if (!controller.signal.aborted) fail(error);
    });
    return () => controller.abort();
  }, [root, selectedId, reload]);

  useEffect(() => {
    if (selected && focusThread.current) {
      focusThread.current = false;
      thread.current?.focus();
    }
  }, [selected]);

  function select(id: string) {
    if (id === selectedId) return;
    focusThread.current = true;
    setError(''); setFormError(undefined); setFeedback(''); setSelected(null); setSelectedId(id); setReply('');
  }

  async function submit(event: FormEvent, kind: 'new' | 'reply') {
    event.preventDefault();
    if (busy.current || (kind === 'reply' && !selected)) return;
    busy.current = true;
    setPending(true); setError(''); setFormError(undefined); setFeedback('');
    try {
      const endpoint = kind === 'new' || !selected ? root : root + '/' + encodeURIComponent(selected.id) + '/replies';
      const ticket = await request<Detail>('POST', endpoint, { body: kind === 'new'
        ? { category, subject, body } : { body: reply, revision: selected?.revision, ...(staff ? { status } : {}) } });
      setSelectedId(ticket.id); setSelected(ticket); setStatus(ticket.status); setReply('');
      if (kind === 'new') { focusThread.current = true; setSubject(''); setBody(''); setOffset(0); }
      setFeedback(kind === 'new' ? 'Ticket submitted.' : 'Reply sent.');
      setReload(value => value + 1);
    } catch (reason) {
      if (!staff && reason instanceof ApiError && (reason.status === 401 || reason.code === 'ACCOUNT_ENFORCED')) fail(reason);
      else setFormError({ kind, message: errorLabel(reason) });
    }
    finally { busy.current = false; setPending(false); }
  }

  const ticketStatus = (value: Status) => !staff && value === 'WAITING_FOR_YOU' ? 'Waiting for you' : states[value];
  return <div className="tc-support-ticket-layout">
    <div className="tc-support-queue" id={staff ? undefined : "support-ticket-history"} tabIndex={staff ? undefined : -1}><Card title={staff ? 'Support queue' : 'Your support tickets'}>
      <p>{staff ? 'Review private requests sent to this instance.' : 'Only you and authorised Trust & Safety staff on this instance can read your requests.'}</p>
      <div className="tc-support-actions">
        <label>Status <select value={filter} onChange={event => {
          setOffset(0); setFilter(event.target.value); setError('');
        }}><option value="">All statuses</option>
          {Object.keys(states).map(key => <option key={key} value={key}>{ticketStatus(key as Status)}</option>)}
        </select></label>
        <Button type="button" tone="quiet" onClick={() => { setError(''); setReload(value => value + 1); }} disabled={pending}>Refresh</Button>
      </div>
      {error ? <p className="ui-notice ui-notice--bad" role="alert">{error}</p> : null}
      {items === null ? error ? null : <p role="status">Loading tickets…</p> : !items.length ? <p>No tickets here.</p> :
        <ul className="tc-support-items">{items.map(ticket => <li key={ticket.id}>
          <Button type="button" tone="quiet" aria-pressed={ticket.id === selectedId}
            onClick={() => select(ticket.id)} disabled={pending}>{ticket.subject}</Button>
          <small>{categories[ticket.category]} · {ticketStatus(ticket.status)} · {date(ticket.updatedAt)}</small>
        </li>)}</ul>}
      <div className="tc-support-actions">
        {offset > 0 ? <Button tone="quiet" onClick={() => setOffset(offset - 50)} disabled={pending}>Previous page</Button> : null}
        {items?.length === 50 ? <Button tone="quiet" onClick={() => setOffset(offset + 50)} disabled={pending}>Next page</Button> : null}
      </div>
    </Card></div>
    <div className="tc-support-work">
    {selectedId && !selected && !error ? <p role="status">Opening ticket…</p> : null}
    {selected ? <div ref={thread} tabIndex={-1} aria-label={'Ticket: ' + selected.subject}><Card title={selected.subject}>
      <p><strong className="tc-support-status">{ticketStatus(selected.status)}</strong> · {categories[selected.category]}</p>
      {feedback ? <p role="status">{feedback}</p> : null}
      <p><small>Ticket reference: {selected.id}</small></p>
      {staff && selected.requesterId ? <p><Link to={'/admin/users/' + encodeURIComponent(selected.requesterId)}>View requester account</Link></p> : null}
      <ol className="tc-support-history">{selected.entries.map(entry => <li key={entry.revision}>
        <strong>{entry.author === 'staff' ? 'Trust & Safety' : staff ? 'Requester' : 'You'}</strong>
        <small>{date(entry.createdAt)}{entry.status ? ' · ' + ticketStatus(entry.status) : ''}</small>
        <p>{entry.body}</p>
      </li>)}</ol>
      {canWrite && (staff || selected.status !== 'RESOLVED') ? <form aria-busy={pending} onSubmit={event => void submit(event, 'reply')}>
        <ErrorSummary error={formError?.kind === 'reply' ? formError.message : ''} />
        {staff ? <label>Status after reply<select value={status} onChange={event => setStatus(event.target.value as Status)}>
          {Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label> : null}
        <label>Reply<textarea required maxLength={4000} value={reply} onChange={event => setReply(event.target.value)} /></label>
        <Button type="submit" disabled={pending || !reply.trim()}>Send reply</Button>
      </form> : null}
    </Card></div> : staff && !selectedId ? <Card title="Ticket conversation"><p>Select a support ticket to read or reply.</p></Card> : null}
    {!staff ? <div id="support-ticket-new" tabIndex={-1} className="tc-support-anchor"><Card title="Open a support ticket">
      <p>For a message or profile, use its report menu in Trycord. To challenge a warning, suspension, ban or other moderation decision, <a href={sectionHref('support-appeals')}>submit a moderation appeal</a> instead.</p>
      <form aria-busy={pending} onSubmit={event => void submit(event, 'new')}>
        <ErrorSummary error={formError?.kind === 'new' ? formError.message : ''} />
        <label>Category<select value={category} onChange={event => setCategory(event.target.value as typeof category)}>
          {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Subject<input required maxLength={160} value={subject} onChange={event => setSubject(event.target.value)} /></label>
        <label>What happened?<textarea required maxLength={4000} value={body} onChange={event => setBody(event.target.value)} /></label>
        <p><small>Don’t include passwords, recovery codes, or payment details.</small></p>
        <Button type="submit" disabled={pending || !subject.trim() || !body.trim()}>Submit ticket</Button>
      </form>
    </Card></div> : null}
    </div>
  </div>;
}

function Appeals({ signedIn, prefill }: { signedIn: boolean; prefill: string }) {
  const [eligible, setEligible] = useState<Eligible[] | null>(null);
  const [mine, setMine] = useState<Appeal[]>([]);
  const [actionId, setActionId] = useState(prefill);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void Promise.all([
      request<Eligible[]>('GET', '/api/appeals/eligible', { signal: controller.signal }),
      request<Appeal[]>('GET', '/api/appeals/mine', { signal: controller.signal }),
    ]).then(([actions, appeals]) => {
      if (!controller.signal.aborted) { setEligible(actions); setMine(appeals); }
    }, error => { if (!controller.signal.aborted) setError(errorLabel(error)); });
    return () => controller.abort();
  }, [signedIn, reload]);

  const actionOptions = (eligible ?? []).filter(action => !action.appeal || action.appeal.status === 'DENIED');
  const validAction = actionId.trim() && (!signedIn || actionOptions.some(action => action.actionId === actionId));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || !validAction || !reason.trim()) return;
    busy.current = true; setPending(true); setError(''); setSuccess('');
    try {
      await request('POST', signedIn ? '/api/appeals/mine' : '/api/appeals', {
        auth: signedIn, body: { actionId: actionId.trim(), reason: reason.trim() }
      });
      setActionId(''); setReason(''); setReload(value => value + 1);
      setSuccess(signedIn ? 'Appeal submitted. Its status appears in your appeal history, not in Support tickets.' :
        'Appeal submitted for review. Appeal history is not available without signing in.');
    } catch (error) {
      setError(signedIn ? errorLabel(error) : 'The appeal could not be submitted. Check the action ID from your sign-in notice and try again later.');
    } finally { busy.current = false; setPending(false); }
  }
  return <div className="tc-support-appeal-layout"><div id="support-appeal-new" className="tc-support-anchor" tabIndex={-1}><Card title="Request a review">
    <p>{signedIn ? 'Request a review of a decision affecting your account or a community you own.' :
      'If a moderation action prevents you from signing in, use the action ID shown in your sign-in notice. This form only submits an appeal; it cannot look up decisions or private tickets.'}</p>
    <ErrorSummary error={error} />
    {signedIn && !eligible && error ? <Button tone="quiet" onClick={() => { setError(''); setReload(value => value + 1); }}>Retry appeals</Button> : null}
    {success ? <p role="status">{success}</p> : null}
    {signedIn && !eligible && !error ? <p role="status">Loading appeals…</p> : null}
    {signedIn && eligible && !actionOptions.length ? <p>No decisions are currently available to appeal.</p> : null}
    {signedIn && !!eligible && !!prefill && !!actionId && !validAction
      ? <Notice>This decision isn’t available to appeal from the signed-in account. If it belongs to another account, switch accounts or use the locked-account form.</Notice> : null}
    {!signedIn || actionOptions.length ? <form aria-busy={pending} onSubmit={event => void submit(event)}>
      {signedIn ? <label>Decision<select required value={actionId} onChange={event => setActionId(event.target.value)}>
        <option value="">Choose a decision</option>{actionOptions.map(action => <option key={action.actionId} value={action.actionId}>
          {words(action.actionType)}{action.serverName ? ' · ' + action.serverName : ''}{action.reason ? ' · ' + action.reason : ''}
        </option>)}
      </select></label> : <label>Action ID<input required maxLength={64} value={actionId} onChange={event => setActionId(event.target.value)} /></label>}
      <label>Why should the decision be reconsidered?<textarea required maxLength={4000} value={reason} onChange={event => setReason(event.target.value)} /></label>
      <Button type="submit" disabled={pending || !validAction || !reason.trim()}>Submit appeal</Button>
    </form> : null}
    </Card></div><div id="support-appeal-history" className="tc-support-anchor" tabIndex={-1}><Card title="Your appeal history">
    {!signedIn ? <p>Sign in to view your appeals and decisions.</p> : !eligible ? <p role="status">{error ? "Appeal history is unavailable." : "Loading appeal history…"}</p> : !mine.length ? <p>No appeals submitted yet.</p> : <ul className="tc-support-items">{mine.map(appeal => <li key={appeal.id}>
      <strong>{words(appeal.actionType)}{appeal.serverName ? ' · ' + appeal.serverName : ''}</strong>
      <p>{appealStatus[appeal.status] || words(appeal.status)}</p>
      {appeal.decisionNote ? <p>{appeal.decisionNote}</p> : null}
    </li>)}</ul>}
  </Card></div></div>;
}
