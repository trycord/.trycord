import { describe, expect, it } from 'vitest';
import { canManageRole, hasGrant, movedIds } from '../../src/features/community/RoleEditor';
import { canModerate, memberControls } from '../../src/features/community/MemberManagement';
import type { RoleAccess } from '../../src/platform/communityAdminApi';

const owner: RoleAccess = { is_owner: true, permissions: ['*'], all: [], descriptions: {} };
const moderator: RoleAccess = { is_owner: false, permissions: ['MANAGE_ROLES', 'BAN_MEMBERS'], all: [], descriptions: {} };
const roles = [{ id: 'rank', name: 'Moderator', position: 4, heldByCaller: true },
  { id: 'peer', name: 'Peer', position: 4 }, { id: 'lower', name: 'Lower', position: 1 }];

describe('community controls', () => {
  it('does not present role actions on an equal- or higher-ranked role', () => {
    expect(canManageRole(moderator, roles, roles[1]!)).toBe(false);
    expect(canManageRole(moderator, roles, roles[2]!)).toBe(true);
    expect(canManageRole(owner, roles, roles[1]!)).toBe(true);
  });

  it('limits staff actions by grant and does not present owner/self punishment', () => {
    const info = { id: 'server', name: 'Workshop', permissions: moderator.permissions };
    const lower = { id: 'other', roles: [{ id: 'lower' }] };
    expect(memberControls(info, roles, lower, 'me')).toEqual({
      nickname: false, roles: true, warning: true, kick: false, ban: true, note: true,
    });
    expect(memberControls(info, roles, { id: 'other', isOwner: true }, 'me').ban).toBe(false);
    expect(memberControls(info, roles, { id: 'me' }, 'me').nickname).toBe(true);
    expect(memberControls(info, roles, { id: 'me' }, 'me').warning).toBe(false);
    expect(memberControls(info, null, lower, 'me').roles).toBe(false);
    expect(canModerate({ ...info, permissions: [] })).toBe(false);
    expect(hasGrant({ permissions: ['*'] }, 'MANAGE_SERVER')).toBe(true);
  });

  it('keeps exact ordered membership of the list when moving a row', () => {
    expect(movedIds(roles, 'rank', 1)).toEqual(['peer', 'rank', 'lower']);
    expect(movedIds(roles, 'rank', -1)).toEqual(['rank', 'peer', 'lower']);
    expect(movedIds(roles, 'missing', 1)).toEqual(['rank', 'peer', 'lower']);
  });
});
