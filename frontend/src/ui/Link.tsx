// An anchor that keeps the client's history routing: a plain left click is
// handled in place, while a new tab, a middle click or a held modifier key
// stays the browser's own behaviour.

import { useContext, type AnchorHTMLAttributes, type MouseEvent } from 'react';
import { ProfilePopupContext, profileLinkId } from '../features/profiles/profilePopup';

import { navigate, routeHref } from '../platform/router';

export function Link({ to, onClick, children, profileWorkspace = false, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; profileWorkspace?: boolean }) {
  const openProfile = useContext(ProfilePopupContext);
  const mayOpenHere = (!rest.target || rest.target === '_self') && rest.download == null;
  const profile = openProfile && mayOpenHere && !profileWorkspace ? profileLinkId(to) : undefined;
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!mayOpenHere) return;
    event.preventDefault();
    if (profile && openProfile) {
      event.currentTarget.focus({ preventScroll: true });
      openProfile(profile);
    } else navigate(to);
  };
  return (
    <a aria-haspopup={profile ? 'dialog' : undefined} {...rest} href={routeHref(to)} onClick={follow}>
      {children}
    </a>
  );
}
