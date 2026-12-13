import { useRef, useState } from 'react';
import { request } from '../platform/api';
import { Dialog } from '../ui/overlays';
import { Button, Notice } from '../ui/primitives';
import { LoadState, useRead } from './PageDirectory';
import './admin-operations.css';
import './admin-database-tools.css';

type Quota = { used: number; limit: number; files: number };
type Backup = { ok?: boolean; backup?: { bytes?: number; gzippedBytes?: number; tables?: number; rows?: number } };
const quota = (signal: AbortSignal) => request<Quota>('GET', '/api/attachments/quota', { signal });

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function bytes(value: number) {
  const size = value >= 1024 ** 3 ? [1024 ** 3, 'GiB'] as const
    : value >= 1024 ** 2 ? [1024 ** 2, 'MiB'] as const : value >= 1024 ? [1024, 'KiB'] as const : [1, 'B'] as const;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value / size[0]) + ' ' + size[1];
}

export function AdminDatabaseTools({ dialect, onBackup }: { dialect?: string; onBackup: () => void }) {
  const usage = useRead(quota, []);
  const [dialog, setDialog] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState<Backup['backup'] | null>(null);
  const busy = useRef(false);
  const mysql = dialect?.toLowerCase() === 'mysql';
  const account = usage.data;
  const validQuota = account && isCount(account.files) && isCount(account.used) && isCount(account.limit);

  async function createBackup() {
    if (!mysql || !dialog || busy.current) return;
    busy.current = true;
    setRunning(true); setError(''); setComplete(null);
    try {
      const result = await request<Backup>('POST', '/api/admin/database/backup', { timeoutMs: 120000 });
      if (result?.ok !== true || !result.backup) throw new Error('Unconfirmed backup');
      // Paths and arbitrary error text can carry deployment details. Only
      // retain the verified counts and sizes the operator needs here.
      const { bytes, gzippedBytes, tables, rows } = result.backup;
      setComplete({ bytes, gzippedBytes, tables, rows });
      setDialog(false);
      onBackup();
    } catch {
      setError('The server did not confirm a verified backup. Check the host backup list before retrying.');
    } finally { busy.current = false; setRunning(false); }
  }

  return <section className="ops-surface adb-tools" aria-label="Database tools">
    <div>
      <h2 className="ops-section-title">Backup operation</h2>
      <p className="ops-section-subtitle">Create a verified full-instance database export on the host. Backups are not downloadable from this console.</p>
    </div>
    {!mysql ? <p className="tp-meta">{dialect
      ? 'Backup creation here requires MySQL. Use the deployment’s host backup process for this database.'
      : 'Backup availability depends on the active database engine.'}</p> : null}
    {mysql ? <div><Button tone="quiet" disabled={running} onClick={() => { setError(''); setDialog(true); }}>Back up now</Button></div> : null}
    {complete ? <Notice tone="good">Verified backup created on the host.
      {isCount(complete.tables) ? ' Tables: ' + complete.tables + '.' : ''}
      {isCount(complete.rows) ? ' Rows: ' + complete.rows + '.' : ''}
      {isCount(complete.gzippedBytes) ? ' Compressed size: ' + bytes(complete.gzippedBytes) + '.'
        : isCount(complete.bytes) ? ' Size: ' + bytes(complete.bytes) + '.' : ''}</Notice> : null}
    <section className="ops-section" aria-label="Attachment usage">
      <h2 className="ops-section-title">Your attachment quota</h2>
      <p className="ops-section-subtitle">This is the allowance for your signed-in account, not the instance’s storage capacity.</p>
      <LoadState waiting={usage.waiting && 'Reading account quota…'} error={usage.error} retry={usage.retry}
        empty={!usage.waiting && !usage.error && !validQuota ? 'The server did not report account quota.' : undefined} />
      {account && validQuota ? <dl className="ops-band" aria-label="Account quota values">
        <div><dt>Used</dt><dd>{bytes(account.used)}</dd></div>
        <div><dt>Allowance</dt><dd>{bytes(account.limit)}</dd></div>
        <div><dt>Attachments</dt><dd>{account.files.toLocaleString()}</dd></div>
      </dl> : null}
    </section>
    {dialog ? <Dialog open title="Back up the active database?"
      description="This reads all database tables and creates a verified full-instance copy on the host. It may add load and use significant disk space."
      onClose={() => { if (!busy.current) setDialog(false); }} actions={<>
        <Button tone="quiet" disabled={running} onClick={() => setDialog(false)}>Cancel</Button>
        <Button disabled={running || !mysql} onClick={() => void createBackup()}>{running ? 'Creating backup…' : 'Create host backup'}</Button>
      </>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </section>;
}
