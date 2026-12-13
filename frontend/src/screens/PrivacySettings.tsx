import { AdvancedSettings, SettingsPanel, SettingsPage } from '../features/settings/SettingsSurface';
// Cards load independently so an error in one section does not hide the rest.

import { useEffect, useState } from 'react';

import {
  Api, type AppealDraft, type BlockedUser, type EligibleAppeal,
  type MemberAppeal, type PrivacyScope, type PrivacySettings, type ReportRow,
} from '../platform/api';
import { AccountDataSettings } from './AccountDataSettings';
import { Button, Notice, Switch, TextField } from '../ui/primitives';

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
  ['profileVisibility', 'Profile visibility', 'Who can open your profile directly'],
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

  function pick(key: 'friendRequests' | 'dms' | 'presence' | 'profileVisibility', value: string): void {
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
        ...(settings.profileVisibility ? { profileVisibility: settings.profileVisibility } : {}),
        ...(typeof settings.discoverable === 'boolean' ? { discoverable: settings.discoverable } : {}),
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
    <SettingsPanel id="visibility" title="Visibility and contact">
      {error ? <Notice tone="bad">{error}</Notice> : null}
      {saved ? <Notice tone="good">{saved}</Notice> : null}
      {settings === null ? (
        <p className="tb-muted" role="status">Reading your contact policy…</p>
      ) : (
        <div className="tb-form">
          {SCOPES.filter(([key]) => key !== 'profileVisibility' || settings.profileVisibility).map(([key, label, hint]) => (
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
          {typeof settings.discoverable === 'boolean' ? <div className="tb-form-actions">
            <span>Show my profile in the public directory</span>
            <Switch label="Show my profile in the public directory" checked={settings.discoverable}
              onChange={(discoverable) => {
                setSettings((previous) => ({ ...(previous || {}), discoverable }));
                setSaved(null);
              }} disabled={saving} />
          </div> : null}
          <div className="tb-form-actions">
            <Button onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save reach'}
            </Button>
          </div>
        </div>
      )}
    </SettingsPanel>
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
    <SettingsPanel id="blocked" title="Blocked accounts">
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
    </SettingsPanel>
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
    <SettingsPanel id="reports" title="Your reports">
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
    </SettingsPanel>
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
    <SettingsPanel id="appeals" title="Appeals">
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
    </SettingsPanel>
  );
}

// -- the page ------------------------------------------------------------------

export function PrivacySettings() {
  return (
    <SettingsPage title="Privacy" summary="Manage who can see or reach you, and control your account data." links={[{ id: 'visibility', name: 'Visibility' }, { id: 'blocked', name: 'Blocked accounts' }, { id: 'reports', name: 'Reports' }, { id: 'appeals', name: 'Appeals' }, { id: 'data', name: 'Account data' }]}>
      <ReachCard />
      <BlocksCard />
      <AdvancedSettings title="Reports and appeals"><ReportsCard /><AppealsCard /></AdvancedSettings>
      <AdvancedSettings title="Export or delete account data"><AccountDataSettings /></AdvancedSettings>
    </SettingsPage>
  );
}
