// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ContainmentActivity from '../../src/features/activities/ContainmentActivity';

afterEach(() => { cleanup(); localStorage.clear(); });

it('launches Quiet Crossing and restores its played round from the menu save', () => {
  render(<ContainmentActivity saveKey="containment-test" onExit={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Scenario', { exact: true }), { target: { value: 'quiet-crossing' } });
  expect(screen.getByText('CHAMBER 09 / QUIET CROSSING')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Start scenario' }));
  expect(screen.getByText(/Round 0 ·/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Resolve round' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  fireEvent.change(screen.getByLabelText('Scenario', { exact: true }), { target: { value: 'shattered-refrain' } });
  expect(screen.getByText('CHAMBER 04 / SHATTERED REFRAIN')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Load local save' }));
  expect(screen.getByText(/Round 1 ·/)).toBeTruthy();
  expect(screen.getByText('CHAMBER 09 / QUIET CROSSING')).toBeTruthy();
});
