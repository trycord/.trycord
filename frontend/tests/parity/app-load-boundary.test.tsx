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

it('hides exception data and links to fresh same-mount documents', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const base = document.createElement('base');
  base.setAttribute('href', '/app/');
  const compat = document.createElement('meta');
  compat.name = 'trycord-history';
  compat.content = 'legacy-server';
  document.head.append(base, compat);
  function BrokenRender(): never { throw new Error('private-error-detail'); }
  try {
    const view = render(<AppLoadBoundary><BrokenRender /></AppLoadBoundary>);
    expect(view.container.textContent).not.toContain('private-error-detail');
    expect(view.getByRole('link', { name: 'Go home' }).getAttribute('href')).toBe('/app/');
    expect(view.getByRole('link', { name: 'Service status' }).getAttribute('href')).toBe('/app/home/status');
    expect(view.getByRole('alert').textContent).not.toMatch(/outage|server is down/i);
  } finally { base.remove(); compat.remove(); }
});
