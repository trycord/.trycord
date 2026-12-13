// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

import { Api } from '../../src/platform/api';
import { PrivacySettings } from '../../src/screens/PrivacySettings';

function quietReads(): void {
  Api.privacy = async () => ({});
  Api.deletionRequest = async () => ({ request: null });
  Api.blocks = async () => [];
  Api.myReports = async () => [];
  Api.eligibleAppeals = async () => [];
  Api.myAppeals = async () => [];
}

afterEach(() => {
  cleanup();
  quietReads();
});

describe('the privacy screen', () => {
  it('saves the reach scopes the reader chose', async () => {
    const saved: unknown[] = [];
    quietReads();
    Api.privacy = async () => ({ friendRequests: 'anyone', dms: 'anyone', presence: 'anyone' });
    Api.setPrivacy = async (body) => { saved.push(body); return body; };

    const view = render(<PrivacySettings />);
    const messages = await view.findByLabelText('Messages');
    fireEvent.change(messages, { target: { value: 'friends' } });
    fireEvent.click(view.getByRole('button', { name: 'Save reach' }));

    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0]).toEqual({ friendRequests: 'anyone', dms: 'friends', presence: 'anyone' });
  });

  it('unblocks a person and rereads the list', async () => {
    let listCalls = 0;
    const unblocked: string[] = [];
    quietReads();
    Api.blocks = async () => {
      listCalls += 1;
      return listCalls === 1 ? [{ id: 'u1', username: 'lin', displayName: 'Lin' }] : [];
    };
    Api.unblockUser = async (id) => { unblocked.push(id); return {}; };

    const view = render(<PrivacySettings />);
    fireEvent.click(await view.findByRole('button', { name: 'Unblock' }));

    await waitFor(() => expect(unblocked).toEqual(['u1']));
    await waitFor(() => expect(listCalls).toBe(2));
    await waitFor(() => expect(view.queryByRole('button', { name: 'Unblock' })).toBeNull());
  });

  it('submits an appeal with an optional reason and evidence', async () => {
    const sent: unknown[] = [];
    quietReads();
    Api.eligibleAppeals = async () => [{ actionId: 'a1', actionType: 'COMMUNITY_TIMEOUT' }];
    Api.appeals = async (body) => { sent.push(body); return {}; };

    const view = render(<PrivacySettings />);
    fireEvent.click(await view.findByRole('button', { name: 'Appeal' }));
    fireEvent.change(view.getByLabelText('Your reason (optional)'), { target: { value: 'A mistake' } });
    fireEvent.change(view.getByLabelText('Image or attachment id (optional)'), { target: { value: 'file-1' } });
    fireEvent.click(view.getByRole('button', { name: 'Submit appeal' }));

    await waitFor(() => expect(sent.length).toBe(1));
    expect(sent[0]).toEqual({
      actionId: 'a1',
      reason: 'A mistake',
      kind: 'ATTACHMENT',
      referenceId: 'file-1',
    });
  });
});
