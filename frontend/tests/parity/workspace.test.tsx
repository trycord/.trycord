// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { Shell } from '../../src/app/Shell';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(Api, originals);
  window.history.replaceState(null, '', '/');
});

describe('the workspace', () => {
  it('is the product layout: rail, column, stage and an inspector when asked', () => {
    Api.servers = async () => [{ id: 's1', name: 'Doors' }];
    const view = render(
      <Shell inspector={<p>People</p>}>
        <p>The stage</p>
      </Shell>,
    );
    expect(view.container.querySelector('.tb-rail')).toBeTruthy();
    expect(view.container.querySelector('.tb-column')).toBeTruthy();
    expect(view.container.querySelector('.tb-stage')?.textContent).toContain('The stage');
    expect(view.container.querySelector('.tb-inspector')?.textContent).toContain('People');
  });

  it('draws the community in the rail without inventing a place', () => {
    Api.servers = async () => [{ id: 's1', name: 'Doors' }];
    const view = render(<Shell><p>The stage</p></Shell>);
    expect(view.container.querySelector('.tb-inspector')).toBeNull();
    expect(view.getByRole('link', { name: 'Doors' })).toBeTruthy();
  });

  it('pins the Activities destination on the desktop rail, including while Quick Play is open', () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: media === '(min-width: 901px)' }));
    window.history.replaceState(null, '', '/home/relay');
    const view = render(<Shell><p>The stage</p></Shell>);
    const rail = view.getByRole('navigation', { name: 'Your places' });
    const activities = within(rail).getByRole('link', { name: 'Activities' });
    expect(activities.getAttribute('href')).toBe('/home/activities');
    expect(activities.getAttribute('aria-current')).toBe('location');
    expect(within(view.getByRole('banner', { name: 'Command bar' })).queryByRole('link', { name: 'Activities' })).toBeNull();
  });

  it('offers the same dedicated destination from Atlas without adding a mobile dock shortcut', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    window.history.replaceState(null, '', '/home/activities');
    const view = render(<Shell><p>The stage</p></Shell>);
    expect(view.queryByRole('link', { name: 'Activities' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Open Atlas' }));
    const activities = within(view.getByRole('dialog', { name: 'Atlas' })).getByRole('link', { name: 'Activities' });
    expect(activities.getAttribute('href')).toBe('/home/activities');
    expect(activities.getAttribute('aria-current')).toBe('page');
  });
});
