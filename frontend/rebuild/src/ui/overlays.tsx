// The contextual layer: one dialog, one menu, one tooltip.
//
// Every popover in the application is these three, so a menu opened on a
// message and a menu opened on a community cannot drift into two different
// looks or two different keyboard behaviours. Focus is managed here, not in
// each caller: a dialog takes focus, keeps Tab inside, closes on Escape and
// gives focus back; a menu is a roving list of its own items.

import {
  useEffect, useRef, type MouseEvent, type ReactNode,
} from 'react';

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
}

export function Dialog({ open, title, description, children, actions, onClose, wide }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () => [...(panel.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])',
    ) || [])];

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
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
    (content || focusables()[0] || panel.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const onVeil = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <div className="ui-dialog-veil" onMouseDown={onVeil}>
      <div
        ref={panel}
        className={'ui-dialog' + (wide ? ' ui-dialog--wide' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="ui-dialog-head">
          <h2 className="ui-dialog-title">{title}</h2>
          <button type="button" className="ui-dialog-close" aria-label="Close" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        {description ? <p className="ui-dialog-text">{description}</p> : null}
        {children ? <div className="ui-dialog-body">{children}</div> : null}
        {actions ? <div className="ui-dialog-actions">{actions}</div> : null}
      </div>
    </div>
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
  x?: number;
  y?: number;
  label?: string;
}

// A menu at a point on the screen - the same component serves a right-click
// and a dropdown whose caller passed its button's rectangle.
export function Menu({ items, onClose, x, y, label = 'Actions' }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointer = (event: Event) => {
      if (panel.current && !panel.current.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { onClose(); return; }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const buttons = [...(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])];
      if (!buttons.length) return;
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    (panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const style = x !== undefined && y !== undefined
    ? { left: Math.max(8, x) + 'px', top: Math.max(8, y) + 'px' }
    : undefined;

  return (
    <div ref={panel} className="ui-menu" role="menu" aria-label={label} style={style}>
      {items.map((item, index) => (item.separator ? (
        <div key={'sep-' + index} className="ui-menu-sep" role="separator" />
      ) : (
        <button
          key={(item.label || 'action') + '-' + index}
          type="button"
          role="menuitem"
          aria-checked={item.checked}
          disabled={item.disabled}
          className={'ui-menu-item' + (item.danger ? ' is-danger' : '')}
          onClick={() => { onClose(); item.onSelect?.(); }}
        >
          {item.checked !== undefined
            ? <span className="ui-menu-icon" aria-hidden="true">{item.checked ? <Icon name="check" size={14} /> : null}</span>
            : item.icon ? <span className="ui-menu-icon" aria-hidden="true">{item.icon}</span> : null}
          <span>{item.label}</span>
        </button>
      )))}
    </div>
  );
}
