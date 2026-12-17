import { createContext } from 'react';

/** Missing outside the signed-in workspace, where profile links remain links. */
export const ProfilePopupContext = createContext<((userId: string) => void) | null>(null);

export function profileLinkId(to: string): string | undefined {
  const match = /^\/users\/([^/?#]+)\/?$/.exec(to);
  if (!match?.[1]) return;
  try {
    const id = decodeURIComponent(match[1]);
    return id && !/[\x00-\x1f\x7f/\\]/.test(id) ? id : undefined;
  } catch { return undefined; }
}
