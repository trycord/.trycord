import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';

export interface ContextualRegions { inspector?: ReactNode; voice?: boolean }
export const WorkspaceRegions = createContext<((regions: ContextualRegions) => () => void) | null>(null);

/** Register only with the current route's shell. Abandoned routes cannot overwrite it. */
export function useWorkspaceRegions(regions: ContextualRegions) {
  const update = useContext(WorkspaceRegions);
  const { inspector, voice } = regions;
  useLayoutEffect(() => update?.({ inspector, voice }), [update, inspector, voice]);
}
