// An anchor that keeps the client's history routing: a plain left click is
// handled in place, while a new tab, a middle click or a held modifier key
// stays the browser's own behaviour.

import type { AnchorHTMLAttributes, MouseEvent } from 'react';

import { navigate, routeHref } from '../platform/router';

export function Link({ to, onClick, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a {...rest} href={routeHref(to)} onClick={follow}>
      {children}
    </a>
  );
}
