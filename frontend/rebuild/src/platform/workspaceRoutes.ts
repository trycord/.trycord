export const WORKSPACE_ROUTES = [
  '/server/:id/workspace',
  '/server/:id/workspace/files', '/server/:id/workspace/file/:item',
  '/server/:id/workspace/boards', '/server/:id/workspace/board/:item', '/server/:id/workspace/board/:item/card/:card',
  '/server/:id/workspace/spaces', '/server/:id/workspace/space/:item',
  '/server/:id/workspace/documents', '/server/:id/workspace/document/:item',
  '/server/:id/workspace/events', '/server/:id/workspace/event/:item',
  '/server/:id/workspace/polls', '/server/:id/workspace/poll/:item',
] as const;
export type WorkspacePattern = typeof WORKSPACE_ROUTES[number];
