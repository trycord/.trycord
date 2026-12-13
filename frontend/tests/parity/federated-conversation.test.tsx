// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { FederatedConversation } from '../../src/features/federation/FederatedConversation';
import { ContinuumApi as Continuum, type FederatedPlace } from '../../src/platform/developerApi';

const place: FederatedPlace = {
  id: 'community', originInstanceId: 'peer', originCommunityId: 'remote', name: 'Remote lab', relationship: 'joined',
  channels: [{id: 'open', name: 'Open', type: 'text', canPost: true}, {id: 'closed', name: 'Closed', type: 'text', canPost: false}],
};
afterEach(() => {cleanup(); vi.restoreAllMocks();});

it('posts a scoped reply, exposes pending instead of delivered, and edits and removes only outbox records', async () => {
  vi.spyOn(Continuum, 'messages').mockResolvedValue([
    {id: 'cached', origin_message_id: 'origin-id', origin_channel_id: 'open', content: 'A remote post', author_display_name: 'Guest'},
    {id: 'other', origin_message_id: 'other', origin_channel_id: 'closed', content: 'Read only'},
  ]);
  const row = {id: 'mine', origin_channel_id: 'open', state: 'pending', content: 'My response'};
  vi.spyOn(Continuum, 'outgoing').mockResolvedValueOnce([]).mockResolvedValueOnce([row]).mockResolvedValueOnce([{...row, content: 'Edited'}]).mockResolvedValue([]);
  const post = vi.spyOn(Continuum, 'post').mockResolvedValue({...row, published: false});
  const edit = vi.spyOn(Continuum, 'editOutgoing').mockResolvedValue({...row, content: 'Edited'});
  const remove = vi.spyOn(Continuum, 'deleteOutgoing').mockResolvedValue({ok: true});
  render(<FederatedConversation place={place} />);
  expect(await screen.findByText('A remote post')).toBeTruthy();
  expect(screen.queryByText('Read only')).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Reply'}));
  expect(screen.getByText('Replying to Guest')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Message for Open'), {target: {value: ' My response '}});
  fireEvent.click(screen.getByRole('button', {name: 'Send to remote community'}));
  await waitFor(() => expect(post).toHaveBeenCalledWith(place, 'open', 'My response', 'origin-id'));
  expect(await screen.findByText('Awaiting the origin’s decision')).toBeTruthy();
  expect(screen.getByText(/has not been published/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Edit message'}));
  fireEvent.change(screen.getByLabelText('Edit outgoing message'), {target: {value: 'Edited'}});
  fireEvent.click(screen.getByRole('button', {name: 'Save outgoing edit'}));
  await waitFor(() => expect(edit).toHaveBeenCalledWith('mine', 'Edited'));
  expect(await screen.findByText('Edited')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Remove message'}));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Remove outgoing message'}));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('mine'));
  fireEvent.change(screen.getByRole('combobox'), {target: {value: 'closed'}});
  expect(await screen.findByText('Read only')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Send to remote community'})).toBeNull();
  expect(screen.queryByRole('button', {name: 'Reply'})).toBeNull();
});
