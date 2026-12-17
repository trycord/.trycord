// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { useWorkspaceRegions } from '../../src/app/WorkspaceRegions';
import { Shell } from '../../src/app/Shell';

const originals = { ...Api };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(Api, originals);
  window.history.replaceState(null, '', '/');
});

const wide = () => vi.stubGlobal('matchMedia', (media: string) => ({ matches: media === '(min-width: 901px)' }));
const people = <p>People</p>;
function Example() { useWorkspaceRegions({inspector:people}); return <p>The stage</p>; }

describe('the workspace', () => {
  it('is the product layout: rail, column, stage and an inspector when asked', () => {
    wide();
    Api.servers = async () => [{ id: 's1', name: 'Doors' }];
    const view = render(
      <Shell pathname="/dms">
        <Example />
      </Shell>,
    );
    expect(view.container.querySelector('.tb-rail')).toBeTruthy();
    expect(view.container.querySelector('.tb-column')).toBeTruthy();
    expect(view.container.querySelector('.tb-stage')?.textContent).toContain('The stage');
    expect(view.container.querySelector('.tb-inspector')?.textContent).toContain('People');
  });

  it('draws the community in the rail without inventing a place', () => {
    wide();
    Api.servers = async () => [{ id: 's1', name: 'Doors' }];
    const view = render(<Shell pathname="/dms"><p>The stage</p></Shell>);
    expect(view.container.querySelector('.tb-inspector')).toBeNull();
    expect(view.getByRole('link', { name: 'Doors' })).toBeTruthy();
  });

  it('puts the Activities library on the open canvas and removes all shell chrome when a game is running', () => {
    wide();
    const view = render(<Shell pathname="/home/activities"><p>The stage</p></Shell>);
    const nav = view.getByRole('navigation', { name: 'Workspace destinations' });
    const activities = within(nav).getByRole('link', { name: 'Activities' });
    expect(activities.getAttribute('href')).toBe('/home/activities');
    expect(activities.getAttribute('aria-current')).toBe('page');
    expect(view.container.querySelector('.tb-column')).toBeNull();
    view.rerender(<Shell pathname="/home/relay"><p>Game stage</p></Shell>);
    expect(view.getByText('Game stage')).toBeTruthy();
    expect(view.queryByRole('banner', { name: 'Command bar' })).toBeNull();
  });

  it('offers the same dedicated destination from Atlas without adding a mobile dock shortcut', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    window.history.replaceState(null, '', '/home/activities');
    const view = render(<Shell pathname="/home/activities"><p>The stage</p></Shell>);
    expect(view.queryByRole('link', { name: 'Activities' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Open Atlas' }));
    const activities = within(view.getByRole('dialog', { name: 'Atlas' })).getByRole('link', { name: 'Activities' });
    expect(activities.getAttribute('href')).toBe('/home/activities');
    expect(activities.getAttribute('aria-current')).toBe('page');
  });
});
