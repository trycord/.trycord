import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/* The same real controls move to the shared strip on desktop. On narrow
   screens they stay within the page, below the compact global bar. */
export const StageToolbarTarget = createContext<HTMLElement | null>(null);

export function StageToolbar({ children }: { children: ReactNode }) {
  const target = useContext(StageToolbarTarget);
  return target ? createPortal(children, target) : children;
}
