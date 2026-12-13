import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../platform/api';
import { CommunityAdminApi, type MemberNote } from '../../platform/communityAdminApi';
import { DateLabel, LoadState, readable, useRead } from '../../screens/PageDirectory';
import { Button, Card, Notice } from '../../ui/primitives';

const MAX_LENGTH = 2000;
function noLongerAccessible(error: unknown) {
  return error instanceof ApiError && (
    [401, 403, 404].includes(error.status) || error.code === 'NOT_A_MEMBER'
  );
}

export function MemberNoteEditor({ server, member, onBusyChange }: {
  server: string; member: string; onBusyChange: (busy: boolean) => void;
}) {
  const result = useRead(signal => CommunityAdminApi.memberNote(server, member, signal), [server, member]);
  return <Card title="Private moderator note">
    <LoadState waiting={result.waiting && 'Reading the moderator note…'} error={result.error} retry={result.retry} />
    {!result.waiting && result.data ? <NoteForm server={server} member={member} initial={result.data.note}
      onBusyChange={onBusyChange} readAgain={result.retry} /> : null}
  </Card>;
}

function NoteForm({ server, member, initial, onBusyChange, readAgain }: {
  server: string; member: string; initial: MemberNote | null;
  onBusyChange: (busy: boolean) => void; readAgain: () => void;
}) {
  const [note, setNote] = useState(initial);
  const [draft, setDraft] = useState(initial?.body || '');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accessLost, setAccessLost] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  useEffect(() => () => {
    inFlight.current?.abort();
    onBusyChange(false);
  }, [onBusyChange]);

  async function mutate(work: (signal: AbortSignal) => Promise<void>) {
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(true); onBusyChange(true); setFeedback(null);
    try { await work(controller.signal); }
    catch (error) {
      if (controller.signal.aborted) return;
      if (noLongerAccessible(error)) {
        // If the role no longer grants access, do not leave the private body
        // displayed while the dialog is open.
        setNote(null); setDraft(''); setDeleting(false); setAccessLost(readable(error));
      } else setFeedback({ ok: false, message: readable(error) });
    } finally {
      if (!controller.signal.aborted) {
        inFlight.current = null;
        setBusy(false); onBusyChange(false);
      }
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (deleting || !text || text.length > MAX_LENGTH || text === note?.body) return;
    void mutate(async signal => {
      const updated = await CommunityAdminApi.saveMemberNote(server, member, text, signal);
      if (signal.aborted) return;
      setNote(updated.note);
      setDraft(updated.note.body);
      setFeedback({ ok: true, message: 'Moderator note saved.' });
    });
  }

  function remove() {
    void mutate(async signal => {
      const result = await CommunityAdminApi.deleteMemberNote(server, member, signal);
      if (signal.aborted) return;
      setNote(null); setDraft(''); setDeleting(false);
      setFeedback({ ok: true, message: result.removed ? 'Moderator note deleted.' : 'No moderator note remains.' });
    });
  }

  if (accessLost) return <LoadState error={accessLost} retry={readAgain} />;
  return <form className="tp-stack" onSubmit={save}>
    <p className="tp-description">Only members with moderation access can read or change this note. Keep it relevant to moderation. Saving replaces the community’s existing note for this member.</p>
    {note ? <p className="tp-meta">Last edited by {note.authorName} · <DateLabel value={note.updatedAt} /></p>
      : <p className="tp-meta">No moderator note has been saved for this member.</p>}
    <label className="tp-field">Moderator note
      <textarea className="ui-input" value={draft} maxLength={MAX_LENGTH} rows={5} disabled={busy || deleting}
        onChange={event => { setDraft(event.currentTarget.value); setFeedback(null); }} />
    </label>
    <p className="tp-meta">{draft.length} / {MAX_LENGTH} characters</p>
    {deleting ? <div className="tp-stack">
      <Notice>Delete the saved note? This cannot be undone.</Notice>
      <div className="tp-actions">
        <Button tone="quiet" disabled={busy} onClick={() => setDeleting(false)}>Keep note</Button>
        <Button tone="danger" disabled={busy} onClick={remove}>Confirm delete note</Button>
      </div>
    </div> : <div className="tp-actions">
      <Button type="submit" disabled={busy || !draft.trim() || draft.trim().length > MAX_LENGTH || draft.trim() === note?.body}>Save moderator note</Button>
      {note ? <Button tone="quiet" disabled={busy} onClick={() => { setDeleting(true); setFeedback(null); }}>Delete moderator note</Button> : null}
    </div>}
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.message}</Notice> : null}
  </form>;
}
