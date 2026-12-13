import { useEffect, useState } from 'react';
import { Api, type ServerMember } from '../../platform/api';
import { PagesApi, type CommunityDetails, type RoleRow } from '../../platform/pagesApi';
import { useStore } from '../../platform/useStore';
import { session } from '../../platform/session';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { MemberManagement, memberControls } from '../community/MemberManagement';

export type MemberActionMode = 'roles' | 'manage';
type MemberTarget = { id: string; username?: string | null; label: string };
type Data = { info: CommunityDetails; roles: RoleRow[]; member: ServerMember };

export function ContextMemberManagement({ serverId, target, mode, onChange, onClose }: {
  serverId: string; target: MemberTarget; mode: MemberActionMode;
  onChange?: () => void; onClose: () => void;
}) {
  const viewerId = useStore(session).user?.id;
  const [data, setData] = useState<Data | null>(null);
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailure('');
    void Promise.all([
      PagesApi.community(serverId, signal),
      PagesApi.roles(serverId, signal),
      Api.serverMembers(serverId, { userId: target.id, q: target.username || undefined, limit: 50, signal }),
    ]).then(([info, roles, page]) => {
      if (signal.aborted) return;
      const member = page.items.find(row => String(row.id) === target.id);
      if (!member) throw new Error('This member is no longer available.');
      setData({ info, roles, member });
    }).catch((error: unknown) => {
      if (!signal.aborted) {
        setData(null);
        setFailure(error instanceof Error ? error.message : 'Could not load member actions.');
      }
    });
    return () => controller.abort();
  }, [serverId, target.id, target.username, version]);

  if (data) {
    const controls = memberControls(data.info, data.roles, data.member, viewerId);
    if ((mode === 'roles' && controls.roles) || (mode === 'manage' &&
      (controls.nickname || controls.roles || controls.warning || controls.kick || controls.ban))) {
      return <MemberManagement server={serverId} member={data.member}
        info={data.info} roles={data.roles} myId={viewerId} rolesOnly={mode === 'roles'}
        onRoleChange={(role, enabled) => setData(previous => {
          if (!previous) return previous;
          const roles = (previous.member.roles || []).filter(entry => entry.id !== role.id);
          return { ...previous, member: { ...previous.member, roles: enabled ? [...roles, role] : roles } };
        })}
        close={onClose} done={() => { setVersion(value => value + 1); onChange?.(); }} />;
    }
  }

  return <Dialog open title={(mode === 'roles' ? 'Roles for ' : 'Manage ') + target.label} onClose={onClose}>
    {failure ? <><Notice tone="bad">{failure}</Notice><Button onClick={() => setVersion(value => value + 1)}>Retry</Button></>
      : data ? <Notice>You don’t have permission to change this member.</Notice>
        : <p role="status">Reading member permissions…</p>}
  </Dialog>;
}
