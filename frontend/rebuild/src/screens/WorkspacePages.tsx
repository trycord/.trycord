import type { WorkspaceArea } from '../platform/workspaceApi';
import { WorkspaceDocuments } from './WorkspaceDocuments';
import { WorkspaceBoards } from './WorkspaceBoards';
import { WorkspaceFiles } from './WorkspaceFiles';
import { WorkspaceEvents } from './WorkspaceEvents';
import { WorkspaceHub } from './WorkspaceLayout';
import { WorkspaceSpaces } from './WorkspaceSpaces';
import { WorkspacePolls } from './WorkspacePolls';

import type { WorkspacePattern } from '../platform/workspaceRoutes';
export { WORKSPACE_ROUTES, type WorkspacePattern } from '../platform/workspaceRoutes';
const AREA_BY_SEGMENT: Record<string, WorkspaceArea> = {
  file: 'files', files: 'files',
  board: 'boards', boards: 'boards',
  space: 'spaces', spaces: 'spaces', document: 'documents', documents: 'documents',
  event: 'events', events: 'events', poll: 'polls', polls: 'polls',
};
export function WorkspacePage({ pattern, server, item, card, viewerId }: {
  pattern: WorkspacePattern; server: string; item?: string; card?: string; viewerId: string;
}) {
  const area = AREA_BY_SEGMENT[pattern.split('/')[4] || ''];
  if (area === 'files') return <WorkspaceFiles server={server} item={item} viewerId={viewerId} />;
  if (area === 'boards') return <WorkspaceBoards server={server} item={item} card={card} viewerId={viewerId} />;
  if (area === 'spaces') return <WorkspaceSpaces key={server + ':' + (item || '')} server={server} item={item} />;
  if (area === 'documents') return <WorkspaceDocuments key={server + ':' + (item || '')} server={server} item={item} viewerId={viewerId} />;
  if (area === 'events') return <WorkspaceEvents key={server + ':' + (item || '')} server={server} item={item} viewerId={viewerId} />;
  if (area === 'polls') return <WorkspacePolls key={server + ':' + (item || '')} server={server} item={item} viewerId={viewerId} />;
  return <WorkspaceHub key={server} server={server} />;
}
