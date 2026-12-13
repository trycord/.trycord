// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { DmHistoryLoading, loadingView, RouteLoading } from '../../src/app/RouteLoading';

afterEach(cleanup);

it('picks the real route’s placeholder shape, without matching unrelated prefixes', () => {
  expect(loadingView('/dms')).toBe('inbox');
  expect(loadingView('/dms/one')).toBe('chat');
  expect(loadingView('/dms-else')).toBe('directory');
  expect(loadingView('/server/community/channel/text')).toBe('chat');
  expect(loadingView('/server/community/channel/text/pins')).toBe('directory');
  expect(loadingView('/server/community/workspace/documents')).toBe('workspace');
  expect(loadingView('/server/community/settings')).toBe('settings');
  expect(loadingView('/settings/appearance')).toBe('settings');
  expect(loadingView('/admin/mail')).toBe('admin');
  expect(loadingView('/reset-password/secret')).toBe('auth');
});

it('announces loading once, hides shapes from assistive technology and exposes no fake interactions', () => {
  const view = render(<RouteLoading pathname="/dms/conversation" />);
  expect(view.getAllByRole('status')).toHaveLength(1);
  expect(view.getByRole('status').textContent).toBe('Loading conversation');
  const skeleton = view.container.querySelector('[data-loading-view="chat"]');
  expect(skeleton?.getAttribute('data-loading-direct')).toBe('true');
  expect(skeleton?.querySelector('.tc-load-message-rows')?.closest('[aria-hidden]')?.getAttribute('aria-hidden')).toBe('true');
  expect(skeleton?.querySelectorAll('button,a,input,textarea')).toHaveLength(0);
  expect(skeleton?.querySelector('.tc-load-compose')).toBeTruthy();
  expect([...skeleton!.querySelectorAll('[data-side]')].map(node => node.getAttribute('data-side')))
    .toEqual(['peer', 'own', 'peer', 'own', 'peer', 'own']);
  view.rerender(<RouteLoading pathname="/server/id/channel/room" />);
  expect(view.container.querySelector('[data-loading-direct]')).toBeNull();
  expect(view.container.querySelector('.tc-load-dm-bubbles')).toBeNull();
  view.rerender(<RouteLoading pathname="/dms" />);
  expect(view.container.querySelector('.tc-load-dm-bubbles')).toBeNull();
  expect(view.getByRole('status').textContent).toBe('Loading direct messages');
});

it('reuses the alternating shapes while DM history loads without faking a second header or composer', () => {
  const view = render(<DmHistoryLoading />);
  expect(view.getAllByRole('status')).toHaveLength(1);
  expect(view.getByRole('status').textContent).toBe('Reading the conversation…');
  const bubbles = view.container.querySelector('.tc-load-dm-bubbles');
  expect(bubbles?.closest('[aria-hidden]')?.getAttribute('aria-hidden')).toBe('true');
  expect(bubbles?.querySelectorAll('[data-side]')).toHaveLength(6);
  expect(view.container.querySelector('header,.tc-load-compose,button,a,input,textarea')).toBeNull();
});
