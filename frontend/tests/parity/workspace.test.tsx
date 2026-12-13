// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { Shell } from '../../src/app/Shell';

const originals = { ...Api };

afterEach(() => {
  cleanup();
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
});
