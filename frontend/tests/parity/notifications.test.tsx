// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { NotificationSettings } from '../../src/screens/NotificationSettings';

const originals = { ...Api };

function stubReads(): void {
  Api.wellbeing = async () => ({ dndEnabled: false, quietStart: 0, quietEnd: 0 });
  Api.servers = async () => [{ id: 's1', name: 'Doors' }];
  Api.notificationPrefs = async () => ({ server: { dm: true }, categories: ['dm', 'mention'] });
  Api.mutes = async () => [];
  Api.channels = async () => ({ channels: [] });
}

afterEach(() => {
  cleanup();
  Object.assign(Api, originals);
});

describe('the notifications screen', () => {
  it('turns do not disturb on through the server', async () => {
    const patched: unknown[] = [];
    stubReads();
    Api.setWellbeing = async (body) => { patched.push(body); return body; };

    const view = render(<NotificationSettings />);
    fireEvent.click(await view.findByRole('switch', { name: 'Do not disturb' }));

    await waitFor(() => expect(patched).toEqual([{ dndEnabled: true }]));
  });

  it('saves quiet hours as minutes of the day', async () => {
    const patched: unknown[] = [];
    stubReads();
    Api.setWellbeing = async (body) => { patched.push(body); return body; };

    const view = render(<NotificationSettings />);
    fireEvent.change(await view.findByLabelText('When quiet hours begin'), { target: { value: '22' } });
    fireEvent.click(view.getByRole('button', { name: 'Save quiet hours' }));

    await waitFor(() => expect(patched).toEqual([
      { quietHoursOn: true, quietStart: 22 * 60, quietEnd: 0 },
    ]));
  });

  it('names a muted channel from the channel tree and unmutes it', async () => {
    const unmuted: string[] = [];
    stubReads();
    Api.mutes = async () => ['c1'];
    Api.channels = async () => ({ channels: [{ id: 'c1', name: 'general' }] });
    Api.unmuteChannel = async (id) => { unmuted.push(id); return {}; };

    const view = render(<NotificationSettings />);
    expect(await view.findByText('#general')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Unmute' }));

    await waitFor(() => expect(unmuted).toEqual(['c1']));
  });

  it('sets one community category without touching the others', async () => {
    const patched: unknown[] = [];
    stubReads();
    Api.setNotificationPrefs = async (body) => { patched.push(body); return {}; };

    const view = render(<NotificationSettings />);
    fireEvent.click(await view.findByRole('switch', { name: 'Mentions in this community' }));

    await waitFor(() => expect(patched).toEqual([{ mention: false, serverId: 's1' }]));
  });
});
