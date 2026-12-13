// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppLoadBoundary } from '../../src/app/AppLoadBoundary';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders a working route as usual', () => {
  const view = render(<AppLoadBoundary><main>Home</main></AppLoadBoundary>);
  expect(view.getByText('Home')).toBeTruthy();
  expect(view.queryByRole('alert')).toBeNull();
});

it('offers a manual reload instead of a blank page after a route chunk fails', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  function BrokenRoute(): never { throw new Error('Failed to fetch dynamically imported module'); }
  const view = render(<AppLoadBoundary><BrokenRoute /></AppLoadBoundary>);
  expect(view.getByRole('alert').textContent).toContain('Trycord couldn’t load this screen');
  expect(view.getByRole('button', { name: 'Reload Trycord' })).toBeTruthy();
});
