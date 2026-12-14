import { describe, expect, it } from 'vitest';
import { workspaceLight } from '../../src/app/workspaceLight';

describe('section-aware workspace light', () => {
  it.each([
    ['/', 'home'], ['/home', 'home'], ['/dms', 'inbox'], ['/friends', 'inbox'],
    ['/dms/thread-1', 'conversation'], ['/dms/thread-2', 'conversation'],
    ['/server/space/channel/room', 'community'], ['/federation/community/remote/space', 'community'], ['/discover/templates', 'discover'],
    ['/settings', 'settings'], ['/settings/appearance', 'settings'], ['/account/security', 'settings'],
    ['/admin/trust', 'admin'], ['/home/search', 'utility'], ['/notifications', 'utility'],
    ['/somewhere-else', 'home'],
  ] as const)('maps %s to %s', (path, name) => expect(workspaceLight(path)).toBe(name));
});
