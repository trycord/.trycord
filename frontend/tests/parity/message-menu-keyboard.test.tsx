// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Menu } from '../../src/ui/overlays';

afterEach(cleanup);

function Actions() {
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  return <>
    <button type="button" onClick={event => setOpener(event.currentTarget)}>Message actions</button>
    <button type="button">Next message</button>
    {opener ? <Menu label="Message actions" items={[{ label: 'Reply' }, { label: 'Copy' }]}
      onClose={() => setOpener(null)} returnFocus={opener} /> : null}
  </>;
}

it.each([false, true])('closes on Tab without swallowing browser traversal (shift=%s)', shiftKey => {
  const view = render(<Actions />);
  const trigger = view.getByRole('button', { name: 'Message actions' });
  fireEvent.click(trigger);
  expect(document.activeElement).toBe(view.getByRole('menuitem', { name: 'Reply' }));
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  const copy = view.getByRole('menuitem', { name: 'Copy' });
  expect(document.activeElement).toBe(copy);
  expect(copy.tabIndex).toBe(-1);
  expect(fireEvent.keyDown(copy, { key: 'Tab', shiftKey })).toBe(true);
  expect(view.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('consumes Escape and restores the trigger without moving to another control', () => {
  const view = render(<Actions />);
  const trigger = view.getByRole('button', { name: 'Message actions' });
  fireEvent.click(trigger);
  expect(fireEvent.keyDown(view.getByRole('menuitem', { name: 'Reply' }), { key: 'Escape' })).toBe(false);
  expect(document.activeElement).toBe(trigger);
});
