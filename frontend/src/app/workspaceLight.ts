import { segmentsOf } from '../platform/router';

export type WorkspaceLight = 'home' | 'inbox' | 'conversation' | 'community' | 'discover' | 'settings' | 'admin' | 'utility';

export function workspaceLight(path: string): WorkspaceLight {
  const segments = segmentsOf(path);
  const [area, section] = segments[0] === 'home' ? segments.slice(1) : segments;
  switch (area) {
    case 'dms': return section ? 'conversation' : 'inbox';
    case 'friends': return 'inbox';
    case 'server': return 'community';
    case 'federation': return section === 'community' ? 'community' : 'discover';
    case 'discover':
    case 'communities':
    case 'instances': return 'discover';
    case 'settings':
    case 'account':
    case 'extensions':
    case 'you': return 'settings';
    case 'admin': return 'admin';
    case 'search':
    case 'notifications':
    case 'collections':
    case 'status':
    case 'support':
    case 'terms':
    case 'privacy':
    case 'legal': return 'utility';
    default: return 'home';
  }
}
