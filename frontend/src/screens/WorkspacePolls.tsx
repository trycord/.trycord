import { useEffect, useId, useState, type FormEvent } from 'react';
import { PagesApi } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { WorkspaceApi, workspaceRoute, type Poll, type PollDetail, type PollInput, type PollResults } from '../platform/workspaceApi';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, useRead } from './PageDirectory';
import { localEventInstant } from './WorkspaceEvents';
import { WorkspaceFieldError, WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess, useWorkspaceAction } from './WorkspaceLayout';

export function pollIsOpen(row: Poll, now = Date.now()) {
  return row.status === 'open' && (!row.opensAt || new Date(row.opensAt).valueOf() <= now)
    && (!row.closesAt || new Date(row.closesAt).valueOf() > now);
}

function PollForm({ server, initial, save, cancel }: {
  server: string; initial?: PollDetail; save: (input: PollInput) => Promise<void>; cancel: () => void;
}) {
  const [question, setQuestion] = useState(initial?.question || '');
  const [options, setOptions] = useState(initial?.options.map((entry) => entry.label).join('\n') || '');
  const [scoring, setScoring] = useState<Poll['scoring']>(initial?.scoring || 'plurality');
  const [multiple, setMultiple] = useState(!!initial?.allowsMultiple);
  const [maxChoices, setMaxChoices] = useState(initial?.maxChoices && initial.maxChoices > 1 ? String(initial.maxChoices) : '2');
  const [anonymous, setAnonymous] = useState(!!initial?.isAnonymous);
  const [onlyRole, setOnlyRole] = useState(false);
  const [role, setRole] = useState('');
  const [quorum, setQuorum] = useState('');
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const roles = useRead((signal) => !initial && onlyRole ? PagesApi.roles(server, signal) : Promise.resolve([]), [server, onlyRole]);

  const action = useWorkspaceAction();
  const fields = useId();
  const field = (name: string) => {
    const id = fields + name;
    return { id, 'aria-invalid': action.invalid === id || undefined, 'aria-describedby': action.invalid === id ? id + '-problem' : undefined };
  };
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      const labels = options.split('\n').map((option) => option.trim()).filter(Boolean);
      if (labels.length < 2 || labels.length > 20) throw new WorkspaceFieldError('Enter two to twenty options.', fields + 'options');
      if (labels.some((label) => label.length > 255)) throw new WorkspaceFieldError('Each option must be 255 characters or fewer.', fields + 'options');
      if (new Set(labels.map((label) => label.toLocaleLowerCase())).size !== labels.length) throw new WorkspaceFieldError('Each option needs a distinct label.', fields + 'options');
      const allowed = scoring === 'plurality' && multiple;
      const limit = Number(maxChoices);
      if (allowed && (!Number.isInteger(limit) || limit < 2 || limit > labels.length)) {
        throw new WorkspaceFieldError('Maximum choices must be at least two and no more than the number of options.', fields + 'maxChoices');
      }
      const extras: Partial<PollInput> = {};
      if (!initial) {
        const opensAt = opens ? localEventInstant(opens) : null;
        const closesAt = closes ? localEventInstant(closes) : null;
        if (opensAt && closesAt && opensAt >= closesAt) throw new WorkspaceFieldError('Closing time must be after opening time.', fields + 'closes');
        if (onlyRole && !roles.data?.some(row => row.id === role)) throw new Error('Choose a community role.');
        if (quorum && (!Number.isSafeInteger(Number(quorum)) || Number(quorum) < 1)) throw new WorkspaceFieldError('The quorum must be a positive whole number.', fields + 'quorum');
        Object.assign(extras, { opensAt, closesAt, eligibility: onlyRole ? 'role' : 'members', requiredRoleId: onlyRole ? role : null, quorum: quorum ? Number(quorum) : null });
      }
      await save({ ...extras, question: question.trim(), options: labels, scoring, isAnonymous: anonymous,
        allowsMultiple: allowed, ...(allowed ? { maxChoices: limit } : {}) });
    });
  }
  return <form className="tp-stack" onSubmit={submit} aria-busy={action.busy}>
    {action.feedback}
    <label className="tp-field">Question<input className="ui-input" value={question} maxLength={500}
      onChange={(e) => setQuestion(e.currentTarget.value)} required /></label>
    <label className="tp-field">One option per line<textarea className="ui-input" rows={5} value={options} {...field('options')}
      onChange={(e) => setOptions(e.currentTarget.value)} required maxLength={5120} /></label>
    <div className="tp-form-row">
      <label className="tp-field">Voting method<select className="ui-input" value={scoring}
        onChange={(e) => setScoring(e.currentTarget.value === 'ranked' ? 'ranked' : 'plurality')}>
        <option value="plurality">Most votes</option><option value="ranked">Ranked preferences</option>
      </select></label>
      {scoring === 'plurality' && multiple ? <label className="tp-field">Maximum choices<input className="ui-input" type="number" min={2} max={20} step={1}
        value={maxChoices} {...field('maxChoices')} onChange={(e) => setMaxChoices(e.currentTarget.value)} required /></label> : null}
    </div>
    <fieldset className="tp-fieldset"><legend>Ballot options</legend>
      {scoring === 'plurality' ? <label><input type="checkbox" role="switch" className="ui-switch-input" checked={multiple} onChange={(e) => setMultiple(e.currentTarget.checked)} />
        {' '}Allow multiple choices</label> : null}
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={anonymous} onChange={(e) => setAnonymous(e.currentTarget.checked)} /> Anonymous ballots</label>
    </fieldset>
    {!initial ? <fieldset className="tp-fieldset"><legend>Schedule and eligibility</legend>
      <label className="tp-field">Opens (local time)<input className="ui-input" type="datetime-local" value={opens} onChange={event => setOpens(event.target.value)} /></label>
      <label className="tp-field">Closes (local time)<input className="ui-input" type="datetime-local" value={closes} {...field('closes')} onChange={event => setCloses(event.target.value)} /></label>
      <label className="tp-field">Quorum<input className="ui-input" type="number" min={1} step={1} value={quorum} {...field('quorum')} onChange={event => setQuorum(event.target.value)} /></label>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={onlyRole} onChange={event => setOnlyRole(event.target.checked)} /> Restrict voting to a role</label>
      {onlyRole ? <>
        <WorkspaceReadState waiting={roles.waiting} error={roles.error} retry={roles.retry} empty={roles.data?.length === 0 ? 'There are no roles to choose from.' : undefined} />
        {roles.data?.length ? <label className="tp-field">Eligible role<select className="ui-input" value={role} onChange={event => setRole(event.target.value)} required>
          <option value="">Choose a role</option>
          {roles.data.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label> : null}
      </> : null}
    </fieldset> : <p className="tp-meta">The schedule and eligibility are set at creation.</p>}
    <div className="tp-actions"><Button tone="quiet" onClick={cancel} disabled={action.busy}>Cancel</Button>
      <Button type="submit" disabled={action.busy || !question.trim()}>{action.busy ? 'Saving…' : initial ? 'Save poll' : 'Create poll'}</Button></div>
  </form>;
}

export function WorkspacePolls({ server, item, viewerId }: { server: string; item?: string; viewerId: string }) {
  return item ? <PollDetailView key={item} server={server} item={item} viewerId={viewerId} /> : <PollList server={server} />;
}
function PollList({ server }: { server: string }) {
  const { can } = useWorkspaceAccess(server);
  const [adding, setAdding] = useState(false);
  const polls = useRead((signal) => WorkspaceApi.polls(server, signal), [server]);
  return <WorkspaceLayout area="polls" server={server} title="Polls" summary="Ask the community a question and record its answer."
    actions={can('SEND_MESSAGES') && !adding ? <Button onClick={() => setAdding(true)}>New poll</Button> : null}>
    {adding ? <Card title="New poll"><PollForm server={server} cancel={() => setAdding(false)} save={async (input) => {
      const row = await WorkspaceApi.savePoll(server, null, input);
      navigate(workspaceRoute(server, 'polls', row.id));
    }} /></Card> : null}
    <Card title="Community polls">
      <WorkspaceReadState skeleton="rows" waiting={(polls.waiting) && 'Loading polls…'} error={polls.error} retry={polls.retry} empty={polls.data?.length === 0 ? 'No polls yet.' : undefined} />
      {polls.data?.length ? <ul className="tp-result-list">
        {polls.data.map((row) => <li className="tp-result" key={row.id}><div className="tp-result-body">
          <Link className="tb-list-link" to={workspaceRoute(server, 'polls', row.id)}><strong>{row.question}</strong></Link>
          <span className="tp-meta">{row.status === 'closed' ? 'Closed' : pollIsOpen(row) ? 'Open' : 'Not accepting votes'}
            {' · '}{row.scoring === 'ranked' ? 'Ranked' : 'Most votes'}{row.isAnonymous ? ' · Anonymous' : ''}</span>
        </div></li>)}
      </ul> : null}
    </Card>
  </WorkspaceLayout>;
}

function ResultCard({ result, rank }: { result: PollResults; rank: boolean }) {
  const snapshot = result.results;
  if (!snapshot) return <p className="tp-empty">No result has been recorded.</p>;
  const max = Math.max(1, ...snapshot.options.map((entry) => rank ? entry.score : entry.votes));
  return <>
    <p className="tp-meta">{snapshot.ballots} {snapshot.ballots === 1 ? 'ballot' : 'ballots'} · {result.closed ? 'Final results' : 'Interim results'}</p>
    <ul className="tp-result-list">{snapshot.options.map((option) => {
      const value = rank ? option.score : option.votes;
      return <li className="tp-result" key={option.id}><div className="tp-result-body">
        <div className="tp-result-header"><strong>{option.label}</strong><span className="tp-meta">
          {value} {rank ? 'points' : 'votes'}{snapshot.winner === option.id ? ' · Winner' : snapshot.tied?.includes(option.id) ? ' · Tied' : ''}
        </span></div>
        <meter className="tw-meter" value={value} min={0} max={max} aria-label={option.label} />
      </div></li>;
    })}</ul>
  </>;
}

function PollDetailView({ server, item, viewerId }: { server: string; item: string; viewerId: string }) {
  const { can } = useWorkspaceAccess(server);
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [recount, setRecount] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [picked, setPicked] = useState<string[]>([]);
  const action = useWorkspaceAction();
  const poll = useRead((signal) => WorkspaceApi.poll(server, item, signal), [server, item]);
  const row = poll.data;
  const canManage = !!row && (row.createdBy === viewerId || can('MANAGE_MESSAGES'));
  const showResults = !!row && (row.status === 'closed' || canManage);
  const results = useRead((signal) => showResults ? WorkspaceApi.results(server, item, signal, recount) : Promise.resolve(null),
    [server, item, showResults, row?.status, recount]);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(clock);
  }, []);
  const open = !!row && pollIsOpen(row, now);
  const ranked = row?.scoring === 'ranked';
  const single = !!row && !ranked && !row.allowsMultiple;
  function choose(id: string) {
    setPicked((previous) => previous.includes(id) ? previous.filter((entry) => entry !== id) : single ? [id] : previous.concat(id));
  }
  function move(index: number, step: number) {
    setPicked((previous) => {
      const next = [...previous];
      const target = index + step;
      if (target < 0 || target >= next.length) return previous;
      const member = next.splice(index, 1)[0];
      if (!member) return previous;
      next.splice(target, 0, member);
      return next;
    });
  }
  return <WorkspaceLayout area="polls" server={server} title={row?.question || 'Poll'}
    summary={row ? (ranked ? 'Ranked preferences' : 'Most votes wins') + (row.isAnonymous ? ' · Anonymous ballots' : '') : 'Community poll'}
    actions={canManage && row?.status !== 'closed' && !row?.hasAnswers && !editing
      ? <Button tone="quiet" onClick={() => { action.clear(); setEditing(true); }}>Edit poll</Button> : null}>
    <WorkspaceReadState waiting={poll.waiting} error={poll.error} retry={poll.retry} />
    {row ? editing ? <Card title="Edit poll">
      <PollForm server={server} initial={row} cancel={() => setEditing(false)} save={async (input) => {
        await WorkspaceApi.savePoll(server, item, input);
        setEditing(false); setPicked([]); poll.retry(); results.retry();
      }} />
    </Card> : <Card title={row.status === 'closed' ? 'Poll closed' : open ? 'Ballot' : 'Not accepting votes'}>
      {row.quorum ? <p className="tp-meta">Quorum: {row.quorum} required ballots.</p> : null}
      {row.eligibility === 'role' ? <p className="tp-meta">Voting is restricted to the eligible community role.</p> : null}
      {row.status !== 'closed' && row.opensAt && new Date(row.opensAt).valueOf() > Date.now()
        ? <p className="tp-meta">Opens <DateLabel value={row.opensAt} /></p> : null}
      {open && can('SEND_MESSAGES') ? <>
        <p className="tp-meta">{ranked ? 'Select your choices in preference order. Use the arrows to adjust your ranking.'
          : single ? 'Choose one option.' : 'Choose up to ' + row.maxChoices + ' options.'}</p>
        <form className="tp-stack" onSubmit={(event) => {
          event.preventDefault();
          if (!picked.length) return;
          void action.run(async () => {
            await WorkspaceApi.vote(server, item, picked);
            poll.retry(); results.retry();
          }, 'Vote saved.');
        }}>
          <fieldset className="tw-ballot"><legend>Poll options</legend>
            {row.options.map((option) => <label className="tw-choice" key={option.id}>
              <input type={single ? 'radio' : 'checkbox'} name={single ? 'poll-' + row.id : undefined}
                checked={picked.includes(option.id)}
                disabled={action.busy || (!ranked && !single && !picked.includes(option.id) && picked.length >= row.maxChoices)}
                onChange={() => choose(option.id)} /> {option.label}
            </label>)}
          </fieldset>
          {ranked && picked.length ? <ol className="tw-ranking" aria-label="Your ranking">
            {picked.map((id, i) => <li key={id}><span>{row.options.find((option) => option.id === id)?.label}</span>
              <Button tone="quiet" disabled={i === 0 || action.busy} aria-label={'Move choice ' + (i + 1) + ' up'} onClick={() => move(i, -1)}>↑</Button>
              <Button tone="quiet" disabled={i === picked.length - 1 || action.busy} aria-label={'Move choice ' + (i + 1) + ' down'} onClick={() => move(i, 1)}>↓</Button>
            </li>)}
          </ol> : null}
          <div><Button type="submit" disabled={action.busy || picked.length === 0}>Submit vote</Button></div>
        </form>
      </> : <ul>{row.options.map((option) => <li key={option.id}>{option.label}</li>)}</ul>}
      {canManage && row.status !== 'closed' ? <div className="tp-actions tw-close">
        {closing ? <>
          <span className="tp-meta">Closing ends voting and records the result.</span>
          <Button tone="quiet" onClick={() => setClosing(false)} disabled={action.busy}>Cancel</Button>
          <Button tone="danger" disabled={action.busy} onClick={() => void action.run(async () => {
            await WorkspaceApi.close(server, item);
            setClosing(false); poll.retry(); results.retry();
          }, 'Poll closed.')}>Confirm close</Button>
        </> : <Button tone="quiet" onClick={() => setClosing(true)}>Close poll</Button>}
      </div> : null}
      {action.feedback}
    </Card> : null}
    {row && showResults ? <Card title="Results">
      {row.status === 'closed' && canManage ? <Button tone="quiet" onClick={() => setRecount(!recount)}>
        {recount ? 'Hide recount' : 'Recount ballots'}
      </Button> : null}
      <WorkspaceReadState error={results.error} waiting={results.waiting} retry={results.retry} />
      {results.data ? <ResultCard result={results.data} rank={!!ranked} /> : null}
      {recount && results.data?.recount ? <section className="tp-stack" aria-label="Recount">
        <h3>Recount</h3><p className="tp-meta">A fresh count. The official recorded result above is unchanged.</p>
        <ResultCard result={{ closed: true, results: results.data.recount }} rank={!!ranked} />
      </section> : null}
    </Card> : row && row.status !== 'closed' ? <Notice>Results are visible to eligible organizers until the poll closes.</Notice> : null}
  </WorkspaceLayout>;
}
