import { useCallback, useState, type FormEvent } from 'react';
import { CommunityAdminApi, type RoleAccess } from '../../platform/communityAdminApi';
import type { RoleRow } from '../../platform/pagesApi';
import { Button, Notice } from '../../ui/primitives';
import { Dialog } from '../../ui/overlays';
import { LoadState, readable, useRead } from '../../screens/PageDirectory';
import './community-settings.css';

const swatches = [
  ['Ember', '#d87345'], ['Gold', '#d2a34b'], ['Jade', '#4ca982'], ['Azure', '#4b98c7'],
  ['Iris', '#866cc9'], ['Rose', '#c4709a'], ['Slate', '#8a94a5'],
] as const;
const hex = /^#[0-9a-f]{6}$/i;

export const permissionName = (permission: string) => permission === 'MENTION_EVERYONE' ? 'Mention @everyone' : permission.toLowerCase().replaceAll('_', ' ');
export function hasGrant(access: { is_owner?: boolean; permissions?: string[] } | null | undefined, grant: string) {
  return !!(access?.is_owner || access?.permissions?.includes('*') || access?.permissions?.includes(grant));
}
export function canManageRole(access: RoleAccess, roles: RoleRow[], role: RoleRow): boolean {
  const top = Math.max(-1, ...roles.filter(row => row.heldByCaller).map(row => row.position ?? -1));
  return access.is_owner || (hasGrant(access, 'MANAGE_ROLES') && role.position != null && top > role.position);
}
export function movedIds<T extends { id: string }>(rows: T[], target: string, delta: -1 | 1) {
  const list = rows.map(row => row.id);
  const index = list.indexOf(target);
  const to = index + delta;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const [picked] = list.splice(index, 1);
  if (picked) list.splice(to, 0, picked);
  return list;
}

export function RoleEditor({ server, role, done, close }: {
  server: string; role: RoleRow; done: (status: string) => void; close: () => void;
}) {
  const catalog = useRead((signal) => CommunityAdminApi.roleAccess(server, signal), [server]);
  const [panel, setPanel] = useState<'display' | 'permissions'>('display');
  const [name, setName] = useState(role.name);
  const [color, setColor] = useState(role.color || '');
  const [permissions, setPermissions] = useState(role.permissions || []);
  const [busy, setBusy] = useState(false);
  const closeDialog = useCallback(() => { if (!busy) close(); }, [busy, close]);
  const [problem, setProblem] = useState('');
  const [deleting, setDeleting] = useState(false);
  const baseline = !!role.is_default;
  const original = role.permissions || [];
  const permissionEdit = catalog.data && original.every(grant => hasGrant(catalog.data, grant));
  const changed = permissions.some(p => !original.includes(p)) || original.some(p => !permissions.includes(p));
  const nameChanged = !baseline && name.trim() !== role.name;
  const colorChanged = color.trim() !== (role.color || '');
  const colorValid = !color.trim() || hex.test(color.trim());
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !colorValid || (changed && !permissionEdit)) return;
    setBusy(true); setProblem('');
    try {
      await CommunityAdminApi.editRole(server, role.id, {
        ...(nameChanged ? { name: name.trim() } : {}),
        ...(colorChanged ? { color: color.trim() || null } : {}),
        ...(changed ? { permissions } : {}),
      });
      done('Role updated.');
    } catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (busy || baseline || !deleting) return;
    setBusy(true); setProblem('');
    try { await CommunityAdminApi.deleteRole(server, role.id); done('Role deleted.'); }
    catch (error) { setProblem(readable(error)); }
    finally { setBusy(false); }
  }
  return <Dialog open wide title={'Manage role: ' + role.name} onClose={closeDialog}>
    {deleting ? <div className="tp-stack">
      <Notice>Deleting this role removes it from all members. This cannot be undone.</Notice>
      <div className="tp-actions"><Button tone="quiet" disabled={busy} onClick={() => setDeleting(false)}>Keep role</Button>
        <Button tone="danger" disabled={busy} onClick={() => void remove()}>Confirm delete role</Button></div>
    </div> : <form className="tp-stack" onSubmit={(event) => void save(event)}>
      <div className="tc-role-panes" role="group" aria-label="Role editor sections">
        <Button tone="quiet" aria-pressed={panel === 'display'} onClick={() => setPanel('display')}>Display</Button>
        <Button tone="quiet" aria-pressed={panel === 'permissions'} onClick={() => setPanel('permissions')}>Permissions</Button>
      </div>
      {panel === 'display' ? <div className="tc-role-display">
        <div className="tp-stack">
          <label className="tp-field">Role name<input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
            disabled={baseline || busy} required maxLength={32} /></label>
          <div className="tc-role-swatches" role="group" aria-label="Preset role colors">
            <button type="button" className="tc-role-swatch tc-role-swatch-default" aria-pressed={!color} aria-label="Default color"
              title="Default color" disabled={busy} onClick={() => setColor('')}>×</button>
            {swatches.map(([label, value]) => <button key={value} type="button" className="tc-role-swatch" aria-label={label}
              aria-pressed={color.toLowerCase() === value} title={label} disabled={busy} onClick={() => setColor(value)}
              style={{ backgroundColor: value }} />)}
          </div>
          <label className="tp-field">Role color (hex, optional)<input className="ui-input" value={color}
            onChange={(event) => setColor(event.currentTarget.value)} placeholder="#dc6129" maxLength={7} disabled={busy}
            aria-invalid={!colorValid} /></label>
          {!colorValid ? <p className="tp-meta">Use six hex digits with a leading #.</p> : null}
        </div>
        <section className="tc-role-preview" aria-label="Role preview">
          <p>Role preview</p>
          <span className="tc-role-chip"><span aria-hidden="true"
            style={color.trim() && colorValid ? { backgroundColor: color.trim() } : undefined} />{name.trim() || 'Unnamed role'}</span>
          <p className="tp-meta">This is how the role appears in member lists.</p>
        </section>
      </div> : <div className="tp-stack">
        <LoadState waiting={catalog.waiting} error={catalog.error} retry={catalog.retry} />
        {catalog.data ? <fieldset className="tp-fieldset" disabled={busy || !permissionEdit}>
          <legend>Permissions</legend>
          {!permissionEdit ? <p className="tp-description">This role includes permissions you cannot delegate. You can still edit its name or color.</p> : null}
          {catalog.data.all.map((grant) => <label key={grant}>
            <input type="checkbox" checked={permissions.includes(grant)} disabled={!hasGrant(catalog.data, grant)}
              onChange={(event) => {
                const on = event.currentTarget.checked;
                setPermissions(previous => on ? [...previous, grant] : previous.filter(item => item !== grant));
              }} /> <span><strong>{permissionName(grant)}</strong> <span className="tp-meta">{catalog.data?.descriptions[grant]}</span></span>
          </label>)}
        </fieldset> : null}
      </div>}
      <div className="tp-actions">
        <Button type="submit" disabled={busy || !name.trim() || !colorValid || !(nameChanged || colorChanged || changed)}>Save role</Button>
        {!baseline ? <Button tone="danger" disabled={busy} onClick={() => setDeleting(true)}>Delete role</Button> : null}
      </div>
    </form>}
    {problem ? <Notice tone="bad">{problem}</Notice> : null}
  </Dialog>;
}
