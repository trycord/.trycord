// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Dialog, Menu, Tooltip } from '../../src/ui/overlays';

afterEach(cleanup);

describe('the contextual layer', () => {
  it('a dialog takes focus, stays on Escape and gives focus back', () => {
    const onClose = vi.fn();
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    document.body.appendChild(opener);
    opener.focus();

    const view = render(
      <Dialog open title="Delete this?" description="It cannot be undone." onClose={onClose}>
        <button type="button">Keep</button>
      </Dialog>,
    );

    const dialog = view.getByRole('dialog', { name: 'Delete this?' });
    expect(dialog).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('Keep');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('a click on the veil closes the dialog, a click inside does not', () => {
    const onClose = vi.fn();
    const view = render(
      <Dialog open title="A question" onClose={onClose}>
        <p>Inside</p>
      </Dialog>,
    );
    fireEvent.mouseDown(view.getByText('Inside'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(view.getByRole('dialog').parentElement as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps dialogs at viewport level and only dismisses the top dialog', () => {
    const bottom = vi.fn();
    const top = vi.fn();
    const view = render(<div style={{ backdropFilter: 'blur(14px)' }}>
      <Dialog open title="First" onClose={bottom}><button>First action</button></Dialog>
      <Dialog open title="Second" onClose={top}><button>Second action</button></Dialog>
    </div>);
    const first = view.getByRole('dialog', { name: 'First' });
    const second = view.getByRole('dialog', { name: 'Second' });
    expect(first.parentElement?.parentElement).toBe(document.body);
    expect(second.parentElement?.parentElement).toBe(document.body);
    expect(document.activeElement?.textContent).toBe('Second action');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(top).toHaveBeenCalledOnce();
    expect(bottom).not.toHaveBeenCalled();
  });

  it('a menu runs the chosen item and closes, and marks danger', () => {
    const onClose = vi.fn();
    const chosen: string[] = [];
    const view = render(
      <Menu
        x={12}
        y={30}
        onClose={onClose}
        items={[
          { label: 'Pin message', onSelect: () => chosen.push('pin') },
          { separator: true },
          { label: 'Delete message', danger: true, onSelect: () => chosen.push('delete') },
          { label: 'Not now', disabled: true },
        ]}
      />,
    );

    expect(view.getByRole('menu').getAttribute('style')).toContain('left: 12px');
    const danger = view.getByRole('menuitem', { name: 'Delete message' });
    expect(danger.className).toContain('is-danger');
    expect((view.getByRole('menuitem', { name: 'Not now' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(view.getByRole('menuitem', { name: 'Pin message' }));
    expect(chosen).toEqual(['pin']);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(danger);
    expect(chosen).toEqual(['pin', 'delete']);
  });

  it('mounts above scrollers and clamps a pointer menu inside the viewport', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const view = render(<div style={{ overflow: 'hidden' }}>
      <Menu x={window.innerWidth} y={window.innerHeight} onClose={onClose} items={[
        { label: 'First' }, { label: 'Disabled', disabled: true }, { label: 'Last' },
      ]} />
    </div>);
    const menu = view.getByRole('menu');
    expect(menu.parentElement).toBe(document.body);
    expect(menu.style.left).toBe((window.innerWidth - 8) + 'px');
    expect(menu.style.top).toBe((window.innerHeight - 8) + 'px');
    expect(document.activeElement?.textContent).toBe('First');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(document.activeElement?.textContent).toBe('Last');
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(document.activeElement).toBe(opener);
    expect(onClose).toHaveBeenCalledOnce();
    opener.remove();
  });

  it('reveals offscreen keyboard focus by scrolling only the menu', () => {
    const view = render(<Menu onClose={() => {}} items={[{ label: 'First' }, { label: 'Last' }]} />);
    const menu = view.getByRole('menu');
    const first = view.getByRole('menuitem', { name: 'First' });
    const last = view.getByRole('menuitem', { name: 'Last' });
    Object.defineProperty(menu, 'clientHeight', { value: 100 });
    const rect = (top: number, height: number) => ({
      x: 0, y: top, left: 0, top, bottom: top + height, right: 200, width: 200, height, toJSON: () => ({}),
    });
    vi.spyOn(menu, 'getBoundingClientRect').mockImplementation(() => rect(30, 100));
    vi.spyOn(first, 'getBoundingClientRect').mockImplementation(() => rect(35 - menu.scrollTop, 42));
    vi.spyOn(last, 'getBoundingClientRect').mockImplementation(() => rect(152 - menu.scrollTop, 42));
    fireEvent.keyDown(first, { key: 'End' });
    expect(document.activeElement).toBe(last);
    expect(menu.scrollTop).toBe(64);
    fireEvent.keyDown(last, { key: 'Home' });
    expect(document.activeElement).toBe(first);
    expect(menu.scrollTop).toBe(5);
  });

  it('a tooltip carries its label for the stylesheet and the reader', () => {
    const html = renderToStaticMarkup(<Tooltip label="Search"><button type="button" aria-label="Search">s</button></Tooltip>);
    expect(html).toContain('data-tooltip="Search"');
  });
});
