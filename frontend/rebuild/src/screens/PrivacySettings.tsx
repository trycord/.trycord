// Privacy, rebuilt from zero on the real contracts.
//
// Five independent cards: reach, blocked people, the reports you filed, the
// appeals you can send, and a copy of your data. Each one owns its own read,
// its own failure and its own reload - one card failing never blanks another.
// The server is the authority; the buttons only call it.

import { useEffect, useState } from 'react';

import {
  Api, type AppealDraft, type BlockedUser, type EligibleAppeal,
  type MemberAppeal, type PrivacyScope, type PrivacySettings, type ReportRow,
} from '../platform/api';
import { Button, Card, Notice, TextField } from '../ui/primitives';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

function when(stamp?: string): string {
  if (!stamp) return '';
  const date = new Date(stamp);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

const SCOPES = [
  ['friendRequests', 'Friend requests', 'Who can ask to be your friend'],
  ['dms', 'Messages', 'Who can open a conversation with you'],
  ['presence', 'Presence', 'Who can tell when you are here'],
] as const;

const SCOPE_VALUES: ReadonlyArray<readonly [PrivacyScope, string]> = [
  ['anyone', 'Anyone'],
  ['friends', 'Friends only'],
  ['nobody', 'Nobody'],
];

// -- who may reach you ---------------------------------------------------------

function ReachCard() {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    Api.privacy()
      .then((value) => { if (live) setSettings(value || {}); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  function pick(key: 'friendRequests' | 'dms' | 'presence', value: string): void {
    setSettings((previous) => ({ ...(previous || {}), [key]: value as PrivacyScope }));
    setSaved(null);
  }

  async function save(): Promise<void> {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const answer = await Api.setPrivacy({
        friendRequests: settings.friendRequests,
        dms: settings.dms,
        presence: settings.presence,
      });
      setSettings((previous) => ({ ...(previous || {}), ...answer }));
      setSaved('Saved.');
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Who may reach you">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {saved ? <Notice tone="good">{saved}</Notice> : null}
      {settings === null ? (
        <p className="tb-muted" role="status">Reading your contact policy…</p>
      ) : (
        <div className="tb-form">
          {SCOPES.map(([key, label, hint]) => (
            <label className="ui-field" key={key}>
              <span className="ui-field-label">{label}</span>
              <select
                className="ui-input"
                aria-label={label}
                value={settings[key] || 'anyone'}
                onChange={(event) => pick(key, event.target.value)}
              >
                {SCOPE_VALUES.map(([value, word]) => (
                  <option key={value} value={value}>{word}</option>
                ))}
              </select>
              <span className="ui-field-note">{hint}</span>
            </label>
          ))}
          <div className="tb-form-actions">
            <Button onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save reach'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// -- blocked -------------------------------------------------------------------

function BlocksCard() {
  const [rows, setRows] = useState<BlockedUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  function load(): void {
    setRows(null);
    setError(null);
    Api.blocks()
      .then((value) => setRows(Array.isArray(value) ? value : []))
      .catch((e: unknown) => setError(message(e)));
  }

  useEffect(load, []);

  async function unblock(row: BlockedUser): Promise<void> {
    setBusy(row.id);
    try {
      await Api.unblockUser(row.id);
      load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Blocked">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {rows === null ? (
        <p className="tb-muted" role="status">Reading the list…</p>
      ) : rows.length === 0 ? (
        <p className="tb-muted">Nobody blocked.</p>
      ) : (
        <ul className="tb-list">
          {rows.map((row) => (
            <li key={row.id} className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{row.displayName || row.username || 'Someone'}</span>
                {row.username ? <span className="tb-list-sub">@{row.username}</span> : null}
              </span>
              <Button tone="quiet" onClick={() => void unblock(row)} disabled={busy === row.id}>
                {busy === row.id ? 'Unblocking…' : 'Unblock'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// -- your reports --------------------------------------------------------------

function ReportsCard() {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Api.myReports()
      .then((value) => { if (live) setRows(Array.isArray(value) ? value : []); })
      .catch((e: unknown) => { if (live) setError(message(e)); });
    return () => { live = false; };
  }, []);

  return (
    <Card title="Your reports">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {rows === null ? (
        <p className="tb-muted" role="status">Reading your reports…</p>
      ) : rows.length === 0 ? (
        <p className="tb-muted">You have not reported anything.</p>
      ) : (
        <ul className="tb-list">
          {rows.map((entry, index) => (
            <li key={entry.id || index} className="tb-list-row">
              <span className="tb-list-main">
                <span className="tb-list-title">{entry.reason || entry.targetType || 'A report'}</span>
                <span className="tb-list-sub">
                  {[entry.status, when(entry.createdAt)].filter(Boolean).join(' · ')}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// -- appeals -------------------------------------------------------------------

function actionWord(value?: string): string {
  return String(value || 'moderation action').toLowerCase().replace(/_/g, ' ');
}

function AppealsCard() {
  const [eligible, setEligible] = useState<EligibleAppeal[] | null>(null);
  const [mine, setMine] = useState<MemberAppeal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [appealing, setAppealing] = useState<EligibleAppeal | null>(null);
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [sending, setSending] = useState(false);

  function load(): void {
    setError(null);
    Promise.all([Api.eligibleAppeals(), Api.myAppeals()])
      .then(([eligibleRows, mineRows]) => {
        setEligible(Array.isArray(eligibleRows) ? eligibleRows : []);
        setMine(Array.isArray(mineRows) ? mineRows : []);
      })
      .catch((e: unknown) => setError(message(e)));
  }

  useEffect(load, []);

  function open(item: EligibleAppeal): void {
    setAppealing(item);
    setReason('');
    setEvidence('');
  }

  async function submit(): Promise<void> {
    if (!appealing) return;
    setSending(true);
    setError(null);
    try {
      const draft: AppealDraft = { actionId: appealing.actionId, reason: reason.trim() };
      const reference = evidence.trim();
      if (reference) {
        draft.kind = 'ATTACHMENT';
        draft.referenceId = reference;
      }
      await Api.appeals(draft);
      setAppealing(null);
      load();
    } catch (e) {
      setError(message(e));
    } finally {
      setSending(false);
    }
  }

  const openItems = (eligible || []).filter((item) => {
    const status = item.appeal?.status;
    return !(status === 'OPEN' || status === 'UNDER_REVIEW' || status === 'APPROVED');
  });

  return (
    <Card title="Appeals">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {eligible === null ? (
        <p className="tb-muted" role="status">Reading your appeals…</p>
      ) : (
        <div className="tb-stack">
          {openItems.length === 0 ? (
            <p className="tb-muted">Nothing you can appeal right now.</p>
          ) : (
            <ul className="tb-list">
              {openItems.map((item) => (
                <li key={item.actionId} className="tb-list-row">
                  <span className="tb-list-main">
                    <span className="tb-list-title">
                      {actionWord(item.actionType)}{item.reason ? ' · ' + item.reason : ''}
                    </span>
                    <span className="tb-list-sub">
                      {[item.serverName, when(item.createdAt)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {appealing?.actionId === item.actionId
                    ? <Button tone="quiet" onClick={() => setAppealing(null)}>Cancel</Button>
                    : <Button tone="quiet" onClick={() => open(item)}>Appeal</Button>}
                </li>
              ))}
            </ul>
          )}

          {appealing ? (
            <form
              className="tb-form"
              onSubmit={(event) => { event.preventDefault(); void submit(); }}
            >
              <p className="tb-muted">
                Appealing {actionWord(appealing.actionType)}. The action stays in place
                until a reviewer decides.
              </p>
              <TextField
                label="Your reason (optional)"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <TextField
                label="Image or attachment id (optional)"
                value={evidence}
                onChange={(event) => setEvidence(event.target.value)}
              />
              <div className="tb-form-actions">
                <Button type="submit" disabled={sending}>
                  {sending ? 'Sending…' : 'Submit appeal'}
                </Button>
              </div>
            </form>
          ) : null}

          <h3 className="tb-subhead">Your appeals</h3>
          {mine.length === 0 ? (
            <p className="tb-muted">No appeals sent yet.</p>
          ) : (
            <ul className="tb-list">
              {mine.map((entry, index) => (
                <li key={entry.id || index} className="tb-list-row">
                  <span className="tb-list-main">
                    <span className="tb-list-title">
                      Appeal: {actionWord(entry.actionType || entry.targetType)}
                    </span>
                    <span className="tb-list-sub">
                      {[entry.status === 'APPROVED' ? 'Upheld' : entry.status,
                        when(entry.createdAt), entry.reason].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

// -- export --------------------------------------------------------------------

function ExportCard() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const payload = await Api.exportMyData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'trycord-export.json';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Your data">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      <p className="tb-muted">Take a copy of everything this instance holds about you.</p>
      <div className="tb-form-actions">
        <Button onClick={() => void download()} disabled={busy}>
          {busy ? 'Preparing…' : 'Export my data'}
        </Button>
      </div>
    </Card>
  );
}

// -- the page ------------------------------------------------------------------

export function PrivacySettings() {
  return (
    <main className="tb-page">
      <header className="tb-page-head">
        <div>
          <p className="tb-kicker">Safety</p>
          <h1 className="tb-title">Privacy</h1>
          <p className="tb-lede">Who can reach you, and who can see you.</p>
        </div>
      </header>
      <ReachCard />
      <BlocksCard />
      <ReportsCard />
      <AppealsCard />
      <ExportCard />
    </main>
  );
}
