// @vitest-environment jsdom
import { render, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import AndromedaActivity from '../../src/features/activities/AndromedaActivity';

afterEach(() => { cleanup(); localStorage.clear(); });

it('builds a second surveyor, shows both active routes, and restores them after loading', () => {
  const view = render(<AndromedaActivity onExit={() => {}} saveKey="andromeda-test" />);
  const button = (name: string | RegExp) => view.getByRole('button', { name });
  fireEvent.click(button('Start campaign'));
  fireEvent.click(button('Shipyards'));
  fireEvent.click(button(/^Surveyor ·/));
  fireEvent.click(button('Close panel'));
  fireEvent.click(button('Next month'));
  fireEvent.click(button('Next month'));
  const select = view.getByRole('combobox', { name: 'Visible system' }) as HTMLSelectElement;
  const targets = Array.from(select.options).filter(option => option.textContent?.endsWith('frontier'));
  expect(targets.length).toBeGreaterThanOrEqual(2);
  fireEvent.change(select, { target: { value: targets[0]!.value } });
  fireEvent.click(button(/^Survey ·/));
  expect((button(/^Survey in progress/) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(select, { target: { value: targets[1]!.value } });
  fireEvent.click(button(/^Survey ·/));
  expect(view.getByText(/^Main mission: Survey System/)).toBeTruthy();
  expect(view.getByText(/^Reserve survey: Survey System/)).toBeTruthy();
  fireEvent.click(button('Save'));
  fireEvent.click(button('Menu'));
  fireEvent.click(button('Load local save'));
  expect(view.getByText(/^Reserve survey: Survey System/)).toBeTruthy();
  fireEvent.click(button('Next month'));
  fireEvent.click(button('Next month'));
  expect(view.getByText('Main mission: Available')).toBeTruthy();
  expect(view.getByText(/2 surveyors/)).toBeTruthy();
});
