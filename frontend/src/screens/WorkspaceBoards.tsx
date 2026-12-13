import { useState, type ReactNode } from 'react';
import { Api, ApiError, type ServerMember } from '../platform/api';
import { BoardsApi, boardPriorities, boardStatuses, boardsRoute, type BoardCardDetail,
  type BoardDetail, type CardInput, type LinkKind } from '../platform/boardsApi';
import { communityRoute } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { visibleInWorkspace, WorkspaceApi, workspaceRoute, type WorkspaceArea, type Space } from '../platform/workspaceApi';
import { Icon } from '../ui/Icon';
import { Link } from '../ui/Link';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, PageLink, useRead } from './PageDirectory';
import { WorkspaceReadState, WorkspaceLayout, useWorkspaceAccess, useWorkspaceAction } from './WorkspaceLayout';
import './workspace-boards.css';

const linkNames: Record<string, string> = { channel: 'Channel', document: 'Document', event: 'Event', message: 'Message', discussion: 'Discussion' };
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const memberName = (member: ServerMember) => member.nickname || member.display_name || member.displayName || member.username || 'Member';
const take = (data: FormData, key: string) => String(data.get(key) || '').trim();
const required = (data: FormData, key: string, label: string) => {
  const value = take(data, key);
  if (!value) throw new Error(label + ' cannot be empty.');
  return value;
};
function inputDate(instant?: string | null) {
  if (!instant) return '';
  const date = new Date(instant);
  if (!Number.isFinite(date.valueOf())) return '';
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function boardDue(value: string, original?: { dueAt: string | null; dueTimezone: string | null }) {
  if (!value) return { dueAt: null, dueTimezone: null };
  if (original?.dueAt && value === inputDate(original.dueAt)) {
    return { dueAt: original.dueAt, dueTimezone: original.dueTimezone };
  }
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf()) || inputDate(date.toISOString()) !== value.slice(0, 16)) {
    throw new Error('Choose a valid date and time in your local time zone.');
  }
  return { dueAt: date.toISOString(), dueTimezone: localZone() };
}

function Field({ title, children }: { title: string; children: ReactNode }) {
  return <label className="tp-field">{title}{children}</label>;
}
function BoardForm({ children, save, submit, cancel, reload }: {
  children: ReactNode; save: (data: FormData) => Promise<void>; submit: string;
  cancel?: () => void; reload?: () => void;
}) {
  const action = useWorkspaceAction();
  const [conflict, setConflict] = useState(false);
  return <form className="tp-stack" aria-busy={action.busy} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void action.run(async () => {
      try { await save(data); }
      catch (error) {
        if (error instanceof ApiError && error.status === 409 && reload) {
          setConflict(true); return;
        }
        throw error;
      }
    });
  }}>
    <fieldset className="tboard-fields" disabled={action.busy}>
      {children}
      {action.feedback}
      {conflict ? <Notice tone="bad">This card changed since you opened it. Your changes weren’t saved. Reload the latest version before trying again.</Notice> : null}
      <div className="tp-actions">
        <Button type="submit" disabled={conflict}>{submit}</Button>
        {conflict && reload ? <Button tone="quiet" onClick={reload}>Reload latest</Button> : null}
        {cancel ? <Button tone="quiet" onClick={cancel}>Cancel</Button> : null}
      </div>
    </fieldset>
  </form>;
}

export function WorkspaceBoards({ server, item, card, viewerId }: {
  server: string; item?: string; card?: string; viewerId: string;
}) {
  const { can } = useWorkspaceAccess(server);
  const spaces = useRead((signal) => WorkspaceApi.spaces(server, signal), [server]);
  const list = useRead((signal) => item ? Promise.resolve(null) : BoardsApi.list(server, signal), [server, item]);
  const detail = useRead((signal) => item ? BoardsApi.board(server, item, signal) : Promise.resolve(null), [server, item]);
  const board = detail.data && visibleInWorkspace(detail.data, spaces.data || []) ? detail.data : null;
  const [creating, setCreating] = useState(false);
  if (item) return <WorkspaceLayout server={server} area={'boards' as WorkspaceArea} title={card ? 'Card details' : board?.name || 'Board'}
    summary={card ? board?.name || 'Workspace board' : board?.description || 'Organize cards into columns and track progress.'}
    actions={<PageLink to={boardsRoute(server, card ? item : undefined)}>{card ? 'Back to board' : 'All boards'}</PageLink>}>
    <WorkspaceReadState waiting={detail.waiting || (!!detail.data?.spaceId && spaces.waiting)} error={detail.error || (detail.data?.spaceId ? spaces.error : null)}
      retry={detail.error ? detail.retry : spaces.retry}
      empty={!board && detail.data?.spaceId ? 'This board belongs to a space you can’t view.' : undefined} />
    {board && (card
      ? <CardDetails server={server} board={board} cardId={card} viewerId={viewerId} manager={can('MANAGE_MESSAGES')} spaces={spaces.data || []} />
      : <BoardColumns server={server} board={board} manager={can('MANAGE_CHANNELS')} canCreate={can('SEND_MESSAGES')} refresh={detail.retry} />)}
  </WorkspaceLayout>;
  const boards = list.data?.filter((board) => visibleInWorkspace(board, spaces.data || []));
  return <WorkspaceLayout server={server} area={'boards' as WorkspaceArea} title="Boards" summary="Track work, group cards into columns, and coordinate milestones."
    actions={can('MANAGE_CHANNELS') ? <Button onClick={() => setCreating(true)} disabled={creating}>New board</Button> : null}>
    {creating && can('MANAGE_CHANNELS') ? <Card title="Create a board">
      <BoardForm submit="Create board" cancel={() => setCreating(false)} save={async (data) => {
        const board = await BoardsApi.create(server, { name: required(data, 'name', 'Name'),
          description: take(data, 'description'), spaceId: take(data, 'space') || null });
        navigate(boardsRoute(server, board.id));
      }}>
        <Field title="Name"><input className="ui-input" name="name" required maxLength={64} /></Field>
        <Field title="Description"><textarea className="ui-input" name="description" rows={3} maxLength={1000} /></Field>
        {spaces.data?.length ? <Field title="Space"><select className="ui-input" name="space">
          <option value="">Entire workspace</option>
          {spaces.data.filter((space) => !space.isPrivate).map((space) => <option key={space.id} value={space.id}>{space.name}</option>)}
        </select></Field> : null}
      </BoardForm>
    </Card> : null}
    <WorkspaceReadState skeleton="cards" waiting={(list.waiting || spaces.waiting) && 'Loading boards…'} error={list.error || spaces.error}
      retry={list.error ? list.retry : spaces.retry} empty={boards?.length === 0 ? 'No boards are visible to you yet.' : undefined} />
    {boards?.length ? <div className="tp-card-grid">{boards.map((board) => <Card key={board.id}
      footer={<PageLink to={boardsRoute(server, board.id)}>Open board<span className="tboard-sr">: {board.name}</span></PageLink>}>
      <div className="tp-card-title"><span className="tp-result-icon"><Icon name="layers" size={18} /></span><h2>{board.name}</h2></div>
      <p className="tp-description">{board.description || 'No description yet.'}</p>
      {board.spaceId ? <span className="tp-meta">{spaces.data?.find((space) => space.id === board.spaceId)?.name}</span> : null}
    </Card>)}</div> : null}
  </WorkspaceLayout>;
}

function BoardColumns({ server, board, manager, canCreate, refresh }: {
  server: string; board: BoardDetail; manager: boolean; canCreate: boolean; refresh: () => void;
}) {
  const [adding, setAdding] = useState<'column' | 'milestone' | null>(null);
  const [addingCard, setAddingCard] = useState<string | null>(null);
  return <>
    <div className="tboard-toolbar">
      <p className="tp-meta">{board.columns.length} columns · {board.cards.length} cards · {board.milestones.length} milestones</p>
      <div className="tp-actions">
        {manager ? <><Button tone="quiet" onClick={() => setAdding('column')} disabled={adding === 'column'}>New column</Button>
          <Button tone="quiet" onClick={() => setAdding('milestone')} disabled={adding === 'milestone'}>New milestone</Button></> : null}
        <Button tone="quiet" onClick={refresh}>Refresh board</Button>
      </div>
    </div>
    {manager && adding ? <Card title={adding === 'column' ? 'Create a column' : 'Create a milestone'}>
      <BoardForm key={adding} submit={adding === 'column' ? 'Create column' : 'Create milestone'} cancel={() => setAdding(null)}
        save={async (data) => {
          const name = required(data, 'name', 'Name');
          if (adding === 'column') await BoardsApi.column(server, board.id, name);
          else await BoardsApi.milestone(server, board.id, { name, description: take(data, 'description'), ...boardDue(take(data, 'due')) });
          setAdding(null); refresh();
        }}>
        <Field title="Name"><input className="ui-input" required name="name" maxLength={adding === 'column' ? 64 : 128} /></Field>
        {adding === 'milestone' ? <><Field title="Description"><textarea className="ui-input" name="description" rows={3} maxLength={1000} /></Field>
          <Field title="Due (optional)"><input className="ui-input" type="datetime-local" name="due" /></Field></> : null}
      </BoardForm>
    </Card> : null}
    {canCreate && addingCard ? <Card title={'New card in ' + board.columns.find((column) => column.id === addingCard)?.name}>
      <CardFields key={addingCard} server={server} submit="Create card" cancel={() => setAddingCard(null)} save={async (input) => {
        const created = await BoardsApi.createCard(server, board.id, { ...input, columnId: addingCard });
        navigate(boardsRoute(server, board.id, created.id));
      }} />
    </Card> : null}
    <div className="tboard-columns" aria-label="Board columns">
      {board.columns.map((column) => {
        const cards = board.cards.filter((card) => card.columnId === column.id);
        return <section className="tboard-column" key={column.id} aria-label={column.name}>
          <div className="tboard-column-head"><h2>{column.name}</h2><span className="tboard-count">{cards.length}</span></div>
          <ul className="tboard-card-list">
            {cards.map((card) => <li key={card.id}><Link to={boardsRoute(server, board.id, card.id)} className="tboard-tile">
              <strong>{card.title}</strong>
              <span className="tboard-tags"><span className="tboard-tag" data-priority={card.priority}>{boardPriorities[card.priority]}</span>
                <span className="tboard-tag">{boardStatuses[card.status]}</span></span>
              {card.dueAt ? <span className="tp-meta">Due <DateLabel value={card.dueAt} /></span> : null}
            </Link></li>)}
          </ul>
          {!cards.length ? <p className="tboard-empty">No cards yet</p> : null}
          {canCreate ? <Button className="tboard-add" tone="quiet" onClick={() => setAddingCard(column.id)} disabled={addingCard === column.id}
            aria-label={'Add card to ' + column.name}><Icon name="plus" size={15} /> Add card</Button> : null}
        </section>;
      })}
    </div>
    {board.milestones.length ? <Card title="Milestones">
      <ul className="tboard-entries">{board.milestones.map((row) => <li key={row.id}><strong>{row.name}</strong>
        {row.description ? <p>{row.description}</p> : null}
        {row.dueAt ? <span className="tp-meta">Due <DateLabel value={row.dueAt} /></span> : null}</li>)}</ul>
    </Card> : null}
  </>;
}

function CardFields({ server, initial, submit, save, cancel, reload }: {
  server: string; initial?: BoardCardDetail; submit: string;
  save: (input: CardInput) => Promise<void>; cancel: () => void; reload?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [assignee, setAssignee] = useState(initial?.assigneeId || '');
  const [pickedName, setPickedName] = useState('');
  const roster = useRead(() => Api.serverMembers(server, { limit: 50, q: query }), [server, query]);
  return <BoardForm submit={submit} cancel={cancel} reload={reload} save={async (data) => {
    const labels = take(data, 'labels').split(',').map((label) => label.trim()).filter(Boolean);
    if (new Set(labels.map((label) => label.toLowerCase())).size > 20 || labels.some((label) => label.length > 64)) {
      throw new Error('Use up to 20 labels, each at most 64 characters.');
    }
    await save({ title: required(data, 'title', 'Title'), body: take(data, 'body'), assigneeId: assignee || null,
      priority: take(data, 'priority') as CardInput['priority'], status: take(data, 'status') as CardInput['status'],
      labels, ...boardDue(take(data, 'due'), initial) });
  }}>
    <Field title="Title"><input className="ui-input" name="title" defaultValue={initial?.title} maxLength={255} required /></Field>
    <Field title="Description"><textarea className="ui-input" name="body" defaultValue={initial?.body} rows={5} maxLength={10000} /></Field>
    <div className="tboard-pair">
      <Field title="Priority"><select className="ui-input" name="priority" defaultValue={initial?.priority || 'normal'}>
        {Object.entries(boardPriorities).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
      <Field title="Status"><select className="ui-input" name="status" defaultValue={initial?.status || 'open'}>
        {Object.entries(boardStatuses).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
    </div>
    <div className="tboard-pair">
      <Field title="Find a member"><div className="tboard-search"><input type="search" className="ui-input" value={search}
        onChange={(event) => setSearch(event.currentTarget.value)} />
        <Button tone="quiet" onClick={() => setQuery(search.trim())}>Find</Button></div></Field>
      <Field title="Assignee"><select className="ui-input" name="assignee" value={assignee} onChange={(event) => {
        const selected = event.currentTarget.value;
        setAssignee(selected); setPickedName(event.currentTarget.selectedOptions[0]?.text || '');
      }}>
        <option value="">Unassigned</option>
        {assignee && !roster.data?.items.some((member) => member.id === assignee) ? <option value={assignee}>{pickedName || 'Current assignee'}</option> : null}
        {roster.data?.items.map((member) => <option key={member.id} value={member.id}>{memberName(member)}</option>)}
      </select></Field>
    </div>
    <WorkspaceReadState waiting={roster.waiting && 'Loading members…'} error={roster.error} retry={roster.retry}
      empty={query && roster.data?.items.length === 0 ? 'No members match that search.' : undefined} />
    <Field title={'Due (optional, ' + localZone() + ')'}><input className="ui-input" name="due" type="datetime-local" defaultValue={inputDate(initial?.dueAt)} /></Field>
    <Field title="Labels (comma separated)"><input className="ui-input" name="labels" defaultValue={initial?.labels.join(', ')} maxLength={1400} /></Field>
  </BoardForm>;
}

function CardDetails({ server, board, cardId, viewerId, manager, spaces }: {
  server: string; board: BoardDetail; cardId: string; viewerId: string; manager: boolean; spaces: Space[];
}) {
  const request = useRead((signal) => BoardsApi.card(server, board.id, cardId, signal), [server, board.id, cardId]);
  const roster = useRead(() => Api.serverMembers(server, { limit: 50 }), [server]);
  const names = new Map(roster.data?.items.map((member) => [member.id, memberName(member)]));
  const [mode, setMode] = useState<'edit' | 'move' | null>(null);
  const [message, setMessage] = useState('');
  function refresh(success = '') {
    setMode(null); request.retry(); setMessage(success);
  }
  const item = request.data;
  if (!item) return <WorkspaceReadState waiting={request.waiting} error={request.error} retry={() => refresh()} />;
  const editable = manager || (viewerId && String(item.createdBy) === String(viewerId));
  const column = board.columns.find((entry) => entry.id === item.columnId);
  const possibleMilestones = board.milestones.filter((entry) => !item.milestones.some((attached) => attached.id === entry.id));
  const due = item.dueAt ? new Date(item.dueAt) : null;
  let dueDate = due?.toLocaleString();
  if (due && item.dueTimezone) {
    try { dueDate = due.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: item.dueTimezone }) + ' (' + item.dueTimezone + ')'; }
    catch { /* use the local date if the server provided an unknown zone */ }
  }
  return <div className="tboard-detail">
    {message ? <Notice tone="good">{message}</Notice> : null}
    <Card title={item.title}>
      <div className="tboard-tags">
        <span className="tboard-tag" data-priority={item.priority}>{boardPriorities[item.priority]} priority</span>
        <span className="tboard-tag">{boardStatuses[item.status]}</span>
        <span className="tboard-tag">{column?.name || 'Unknown column'}</span>
      </div>
      <p className="tboard-body">{item.body || 'No description yet.'}</p>
      <dl className="tboard-meta">
        <div><dt>Assignee</dt><dd>{item.assigneeId ? names.get(item.assigneeId) || 'Assigned member' : 'Unassigned'}</dd></div>
        <div><dt>Due</dt><dd>{dueDate || 'No due date'}</dd></div>
        <div><dt>Version</dt><dd>{item.version}</dd></div>
      </dl>
      {item.labels.length ? <ul className="tboard-tags" aria-label="Labels">{item.labels.map((label) => <li className="tboard-tag" key={label}>{label}</li>)}</ul> : null}
      <div className="tp-actions">
        {editable ? <><Button tone="quiet" onClick={() => setMode('edit')} disabled={mode === 'edit'}>Edit card</Button>
          {board.columns.length > 1 ? <Button tone="quiet" onClick={() => setMode('move')} disabled={mode === 'move'}>Move card</Button> : null}</> : null}
        <Button tone="quiet" onClick={() => refresh()}>Refresh card</Button>
      </div>
    </Card>
    {editable && mode === 'edit' ? <Card title="Edit card">
      <CardFields server={server} initial={item} submit="Save changes" cancel={() => setMode(null)} reload={() => refresh()} save={async (input) => {
        await BoardsApi.editCard(server, board.id, item.id, { ...input, version: item.version });
        refresh('Card updated.');
      }} />
    </Card> : null}
    {editable && mode === 'move' ? <Card title="Move to another column">
      <BoardForm submit="Move" cancel={() => setMode(null)} reload={() => refresh()} save={async (data) => {
        const columnId = required(data, 'column', 'Column');
        const currentBoard = await BoardsApi.board(server, board.id);
        const position = currentBoard.cards.filter((card) => card.columnId === columnId)
          .reduce((max, card) => Math.max(max, card.position), -1) + 1;
        await BoardsApi.moveCard(server, board.id, item.id, { columnId, version: item.version, position });
        refresh('Card moved.');
      }}>
        <Field title="Destination column"><select name="column" className="ui-input" required defaultValue="">
          <option value="" disabled>Choose a column</option>
          {board.columns.filter((row) => row.id !== item.columnId).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
      </BoardForm>
    </Card> : null}
    <CardReferences server={server} board={board.id} item={item} editable={!!editable} spaces={spaces} refresh={refresh} />
    <Card title="Milestones">
      {item.milestones.length ? <ul className="tboard-entries">{item.milestones.map((row) => <li key={row.id}>
        <strong>{row.name}</strong>{row.dueAt ? <span className="tp-meta"> · Due <DateLabel value={row.dueAt} /></span> : null}
      </li>)}</ul> : <p className="tp-meta">No milestones attached.</p>}
      {editable && possibleMilestones.length ? <BoardForm submit="Attach milestone" save={async (data) => {
        await BoardsApi.attachMilestone(server, board.id, item.id, required(data, 'milestone', 'Milestone'));
        refresh('Milestone attached.');
      }}>
        <Field title="Board milestone"><select className="ui-input" name="milestone" required defaultValue="">
          <option value="" disabled>Choose a milestone</option>
          {possibleMilestones.map((milestone) => <option key={milestone.id} value={milestone.id}>{milestone.name}</option>)}
        </select></Field>
      </BoardForm> : null}
    </Card>
    <Card title="Activity">
      {item.activity.length ? <ol className="tboard-entries">{item.activity.slice().reverse().map((entry) => <li key={entry.id}>
        <strong>{entry.field === 'created' || entry.field === 'created from message' ? 'Card created' :
          entry.field === 'column' ? 'Card moved' : entry.field === 'milestone' ? 'Milestone attached' :
          'Changed ' + (entry.field || 'card').replaceAll('_', ' ')}</strong>
        <span className="tp-meta"> · {names.get(entry.actorId) || 'Member'} · <DateLabel value={entry.createdAt} /></span>
      </li>)}</ol> : <p className="tp-meta">No activity yet.</p>}
    </Card>
  </div>;
}

function CardReferences({ server, board, item, editable, spaces, refresh }: {
  server: string; board: string; item: BoardCardDetail; editable: boolean; spaces: Space[]; refresh: (message: string) => void;
}) {
  const [kind, setKind] = useState<LinkKind>('channel');
  const [adding, setAdding] = useState(false);
  const channels = useRead(() => Api.channels(server), [server]);
  const docs = useRead((signal) => adding || item.links.some((link) => link.kind === 'document')
    ? WorkspaceApi.documents(server, '', 0, signal) : Promise.resolve([]), [server, adding, item.links.length]);
  const events = useRead((signal) => adding || item.links.some((link) => link.kind === 'event')
    ? WorkspaceApi.events(server, signal) : Promise.resolve([]), [server, adding, item.links.length]);
  const options = {
    channel: (channels.data?.channels || []).map((row) => ({ id: row.id, name: '#' + row.name, to: communityRoute(server, row.id) })),
    document: (docs.data || []).filter((row) => visibleInWorkspace(row, spaces))
      .map((row) => ({ id: row.id, name: row.title, to: workspaceRoute(server, 'documents', row.id) })),
    event: (events.data || []).filter((row) => visibleInWorkspace(row, spaces))
      .map((row) => ({ id: row.id, name: row.title, to: workspaceRoute(server, 'events', row.id) })),
  };
  const lookup = kind === 'channel' ? channels : kind === 'event' ? events : docs;
  const source = options.channel.find((row) => row.id === item.sourceChannelId);
  const available = options[kind].filter((row) => !item.links.some((link) => link.kind === kind && link.targetId === row.id));
  return <Card title="References">
    {source ? <p className="tp-meta">Source channel: <Link to={source.to}>{source.name}</Link></p> : null}
    {item.links.length ? <ul className="tboard-entries">{item.links.map((link) => {
      const row = link.kind === 'message' || link.kind === 'discussion' ? null
        : options[link.kind].find((candidate) => candidate.id === link.targetId);
      return <li key={link.id}>{row ? <Link to={row.to}>{row.name}</Link>
        : <span>{linkNames[link.kind] || 'Reference'} <span className="tp-meta">· no direct link here</span></span>}</li>;
    })}</ul> : <p className="tp-meta">No references yet.</p>}
    {editable && !adding ? <Button tone="quiet" onClick={() => setAdding(true)}>Add reference</Button> : null}
    {editable && adding ? <BoardForm submit="Add reference" cancel={() => setAdding(false)} save={async (data) => {
      const targetId = required(data, 'target', 'Reference');
      if (!available.some((row) => row.id === targetId)) throw new Error('Choose a visible community reference.');
      await BoardsApi.link(server, board, item.id, { kind, targetId });
      refresh('Reference added.');
    }}>
      <Field title="Reference kind"><select className="ui-input" value={kind} onChange={(event) => setKind(event.currentTarget.value as LinkKind)}>
        <option value="channel">Channel</option><option value="document">Document</option><option value="event">Event</option>
      </select></Field>
      <WorkspaceReadState error={lookup.error} waiting={lookup.waiting} retry={lookup.retry} />
      <Field title="Reference to link"><select key={kind} className="ui-input" name="target" defaultValue="" required>
        <option value="" disabled>{available.length ? 'Choose a reference' : 'No available references'}</option>
        {available.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></Field>
    </BoardForm> : null}
  </Card>;
}
