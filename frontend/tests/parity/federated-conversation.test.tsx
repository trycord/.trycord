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
  const view = render(<FederatedConversation place={place} channel={place.channels![0]!} />);
  expect(await screen.findByText('A remote post')).toBeTruthy();
  expect(screen.queryByText('Read only')).toBeNull();
  fireEvent.click(screen.getByRole('button', {name: 'Reply'}));
  expect(screen.getByText('Replying to Guest')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Message #Open'), {target: {value: ' My response '}});
  fireEvent.click(screen.getByRole('button', {name: 'Send'}));
  await waitFor(() => expect(post).toHaveBeenCalledWith(place, 'open', 'My response', 'origin-id'));
  expect(await screen.findByText('Sending…')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Edit message'}));
  fireEvent.change(screen.getByRole('textbox', {name: 'Edit message'}), {target: {value: 'Edited'}});
  fireEvent.click(screen.getByRole('button', {name: 'Save'}));
  await waitFor(() => expect(edit).toHaveBeenCalledWith('mine', 'Edited'));
  expect(await screen.findByText('Edited')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', {name: 'Remove message'}));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: 'Remove outgoing message'}));
  await waitFor(() => expect(remove).toHaveBeenCalledWith('mine'));
  view.rerender(<FederatedConversation key="closed" place={place} channel={place.channels![1]!} />);
  expect(await screen.findByText('Read only')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Send'})).toBeNull();
  expect(screen.queryByRole('button', {name: 'Reply'})).toBeNull();
});

it('shows delivery failures without inventing refusals or keeping success labels in chat', async () => {
  vi.spyOn(Continuum, 'messages').mockResolvedValue([]);
  const row = {origin_channel_id: 'open', state: 'pending', created_at: new Date().toISOString()};
  const outgoing = vi.spyOn(Continuum, 'outgoing').mockResolvedValue([
    {...row, id: 'net', content: 'Network retry', delivery_state: 'retrying'},
    {...row, id: 'gone', content: 'No route', delivery_state: 'failed'},
    {...row, id: 'slow', content: 'Delayed receipt', delivery_state: 'unconfirmed'},
    {...row, id: 'legacy', content: 'Older Pi', created_at: new Date(Date.now() - 60000).toISOString()},
    {...row, id: 'refused', content: 'Closed channel', state: 'refused', reason: 'Posting is disabled'},
  ]);
  render(<FederatedConversation place={place} channel={place.channels![0]!} />);
  expect(await screen.findByText('Could not send')).toBeTruthy();
  expect(screen.getByText('Connection interrupted. Retrying…')).toBeTruthy();
  expect(screen.getAllByText('Delivery not confirmed')).toHaveLength(2);
  expect(screen.getByText('Not posted · Posting is disabled')).toBeTruthy();
  outgoing.mockResolvedValue([{...row, id: 'slow', content: 'Delayed receipt', state: 'accepted'}]);
  fireEvent.click(screen.getByRole('button', {name: 'Refresh relayed messages'}));
  await waitFor(() => expect(screen.queryByText('Delivery not confirmed')).toBeNull());
  expect(screen.getByText('Delayed receipt')).toBeTruthy();
  expect(screen.queryByText(/accepted by/i)).toBeNull();
});
