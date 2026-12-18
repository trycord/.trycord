// The contextual layer: one dialog, one menu, one tooltip.
//
// Every popover in the application is these three, so a menu opened on a
// message and a menu opened on a community cannot drift into two different
// looks or two different keyboard behaviours. Focus is managed here, not in
// each caller: a dialog takes focus, keeps Tab inside, closes on Escape and
// gives focus back; a menu is a roving list of its own items.

import {
  useEffect, useLayoutEffect, useRef, type MouseEvent, type ReactNode,
} from 'react';

import { createPortal } from 'react-dom';

import { Icon } from './Icon';

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  // The bubble is drawn by the stylesheet from this attribute; the label is
  // also the accessible name the wrapped control should already carry.
  return <span className="ui-tooltip" data-tooltip={label}>{children}</span>;
}

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  navigation?: boolean;
  mobileProfile?: boolean;
  profileExpanded?: boolean;
  handle?: ReactNode;
  fullscreen?: boolean;
  backLabel?: string;
}

export function Dialog({ open, title, description, children, actions, onClose, wide, navigation, mobileProfile, profileExpanded, handle, fullscreen, backLabel }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () => [...(panel.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])',
    ) || [])].filter(item => !item.closest('[hidden], [inert]'));

    const onKey = (event: KeyboardEvent) => {
      // A menu opened from a dialog is portaled above it. Let the menu
      // handle its own keys before closing or moving focus in the dialog.
      if (document.activeElement?.closest('.ui-menu')) return;
      const overlays = document.querySelectorAll('body > .ui-dialog-veil');
      if (panel.current?.parentElement !== overlays[overlays.length - 1]) return;
      if (event.key === 'Escape') {
        if (event.target instanceof Element && panel.current?.contains(event.target)
          && event.target.closest('[data-game-viewport], .tc-activity-display[data-display="expanded"], .tc-activity-display[data-display="native"]')) return;
        event.stopPropagation();
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey, true);
    // The first control of the content wins over the close button: a dialog
    // opened to ask something puts the cursor on the thing being asked.
    const content = panel.current?.querySelector<HTMLElement>(
      '.ui-dialog-body button, .ui-dialog-body [href], .ui-dialog-body input, .ui-dialog-body select, .ui-dialog-body textarea',
    );
    (panel.current?.querySelector<HTMLElement>('.ui-dialog-back') || content || focusables()[0] || panel.current)?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const element = veil.current;
    if (!open || !fullscreen || !viewport || !element) return;
    const update = () => {
      // A software keyboard can shrink the visible viewport without resizing
      // the layout viewport. Let browser pinch zoom stay browser-controlled.
      if (Math.abs(viewport.scale - 1) > .01 || viewport.height <= 0) {
        element.style.removeProperty('--ui-fullscreen-height');
        element.style.removeProperty('--ui-fullscreen-top');
        return;
      }
      element.style.setProperty('--ui-fullscreen-height', viewport.height + 'px');
      element.style.setProperty('--ui-fullscreen-top', viewport.offsetTop + 'px');
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      element.style.removeProperty('--ui-fullscreen-height');
      element.style.removeProperty('--ui-fullscreen-top');
    };
  }, [open, fullscreen]);

  if (!open || typeof document === 'undefined') return null;

  const onVeil = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  // Like menus, dialogs cannot be fixed to a scroller or a frosted pane:
  // backdrop-filter makes that ancestor a containing block.
  return createPortal(
    <div ref={veil} className={'ui-dialog-veil' + (fullscreen ? ' ui-dialog-veil--fullscreen' : '') + (navigation ? ' ui-dialog-veil--navigation' : '') + (mobileProfile ? ' ui-dialog-veil--mobile-profile' : '')} data-profile-expanded={profileExpanded || undefined} onMouseDown={onVeil}>
      <div
        ref={panel}
        className={'ui-dialog' + (wide ? ' ui-dialog--wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        {handle}
        {backLabel ? <div className="ui-dialog-head">
          <button type="button" className="ui-dialog-close ui-dialog-back" aria-label={backLabel} onClick={onClose}>
            <Icon name="chevron-left" size={23} />
          </button>
          <div className="ui-dialog-heading">
            <h2 className="ui-dialog-title">{title}</h2>
            {description ? <p className="ui-dialog-text">{description}</p> : null}
          </div>
        </div> : <div className="ui-dialog-head">
          <h2 className="ui-dialog-title">{title}</h2>
          <button type="button" className="ui-dialog-close" aria-label="Close" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>}
        {!backLabel && description ? <p className="ui-dialog-text">{description}</p> : null}
        {children ? <div className="ui-dialog-body">{children}</div> : null}
        {actions ? <div className="ui-dialog-actions">{actions}</div> : null}
      </div>
    </div>, document.body,
  );
}

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  // A choice that is on or off (density, a filter): the mark says which,
  // and aria-checked says it to a reader who cannot see the mark.
  checked?: boolean;
}

export interface MenuProps {
  items: MenuItem[];
  onClose: () => void;
  returnFocus?: HTMLElement;
  x?: number;
  y?: number;
  label?: string;
}

// A menu at a point on the screen - the same component serves a right-click
// and a dropdown whose caller passed its button's rectangle.
export function Menu({ items, onClose, x, y, label = 'Actions', returnFocus }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const opener = useRef<HTMLElement | null>(null);
  closeRef.current = onClose;

  function dismiss(restore: boolean) {
    if (restore && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    closeRef.current();
  }

  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const place = () => {
      const bounds = node.getBoundingClientRect();
      node.style.left = Math.max(8, Math.min(x ?? 8, window.innerWidth - bounds.width - 8)) + 'px';
      node.style.top = Math.max(8, Math.min(y ?? 8, window.innerHeight - bounds.height - 8)) + 'px';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [x, y, items.length]);

  useLayoutEffect(() => {
    opener.current = returnFocus ?? document.activeElement as HTMLElement | null;
    const buttons = () => [...(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])];
    const onPointer = (event: Event) => {
      if (panel.current && !panel.current.contains(event.target as Node)) dismiss(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (!panel.current?.contains(document.activeElement)) return;
      if (event.key === 'Escape' || event.key === 'Tab') {
        // Escape returns to the opener. Tab (including Shift+Tab) must
        // continue the page's tab order from that opener in the same press.
        if (event.key === 'Escape') event.preventDefault();
        event.stopPropagation();
        dismiss(true);
        return;
      }
      const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const items = buttons();
      if (!items.length) return;
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
      const target = items[next];
      const menu = panel.current;
      if (!target || !menu) return;
      target.focus({ preventScroll: true });
      // Reveal keyboard focus inside the menu, without moving the conversation
      // or dialog behind this fixed overlay.
      const bounds = target.getBoundingClientRect();
      const top = menu.getBoundingClientRect().top + menu.clientTop;
      const bottom = top + menu.clientHeight;
      if (bounds.top < top) menu.scrollTop += bounds.top - top;
      else if (bounds.bottom > bottom) menu.scrollTop += bounds.bottom - bottom;
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    (buttons()[0] || panel.current)?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
      if (panel.current?.contains(document.activeElement) && opener.current?.isConnected) {
        opener.current.focus({ preventScroll: true });
      }
    };
  }, [x, y, returnFocus]);

  if (typeof document === 'undefined') return null;
  // A fixed menu must be outside scroll containers and frosted surfaces.
  return createPortal(
    <div ref={panel} className="ui-menu" role="menu" aria-label={label} tabIndex={-1}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}>
      {items.map((item, index) => (item.separator ? (
        <div key={'sep-' + index} className="ui-menu-sep" role="separator" />
      ) : (
        <button
          key={(item.label || 'action') + '-' + index}
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-checked={item.checked}
          tabIndex={-1}
          disabled={item.disabled}
          className={'ui-menu-item' + (item.danger ? ' is-danger' : '')}
          onClick={() => { dismiss(true); item.onSelect?.(); }}
        >
          {item.checked !== undefined
            ? <span className="ui-menu-icon" aria-hidden="true">{item.checked ? <Icon name="check" size={14} /> : null}</span>
            : item.icon ? <span className="ui-menu-icon" aria-hidden="true">{item.icon}</span> : null}
          <span>{item.label}</span>
        </button>
      )))}
    </div>, document.body,
  );
}
