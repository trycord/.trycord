import {ApiClient} from '../../api/client';
import {changeConversationPreferences, conversations} from '../../api/endpoints';
import {conversationAvatar, conversationPreview, conversationTitle} from '../conversationInbox';

function fixtureClient(raw: unknown) {
  const request = jest.fn(async (_url: string, _init: unknown) => ({
    ok: true, status: 200, headers: {}, json: async () => raw,
  }));
  return {request, api: new ApiClient({baseUrl: 'https://instance.example.test', token: 'fixture-private-token', fetchImpl: request})};
}

test('reads native inbox data from the real DM list shape, including safe images and older-server fallbacks', async () => {
  const {request, api} = fixtureClient([
    {id: 'direct', peer: {id: 'peer', username: 'nic', displayName: 'Nic', avatarUrl: '/api/attachments/profile/pf-12ab'},
      unreadCount: 2, updatedAt: '2026-12-01T10:00:00Z', lastMessage: {id: 'm', content: '  Hello   from Trycord ', createdAt: '2026-12-01T09:00:00Z'}},
    {id: 'group', name: 'Team room', isGroup: true, avatarUrl: '/api/attachments/conversation/cv-123', pinned: true, muted: false,
      lastMessage: {id: 'encrypted', content: 'private-envelope', encrypted: true}},
    {id: 'legacy', peer: {id: 'peer', username: 'old', avatarUrl: 'https://different.example.test/api/attachments/profile/pf-12ab'},
      messages: [{id: 'old-message', content: '', attachments: [{id: 'a', url: '/api/attachments/a'}]}]},
  ]);
  const [direct, group, legacy] = await conversations(api);
  expect(request.mock.calls[0]?.[0]).toBe('https://instance.example.test/api/dms');
  expect(conversationTitle(direct)).toBe('Nic');
  expect(conversationPreview(direct)).toBe('Hello from Trycord');
  expect(direct.lastMessageAt).toBe('2026-12-01T09:00:00Z');
  expect(direct.unreadCount).toBe(2);
  expect(direct.preferences).toBeUndefined();
  expect(conversationAvatar(direct, api.base, api.bearer)?.uri).toBe('https://instance.example.test/api/attachments/profile/pf-12ab');
  expect(conversationTitle(group)).toBe('Team room');
  expect(conversationPreview(group)).toBe('Encrypted message');
  expect(group.preferences).toEqual({pinned: true, muted: false});
  expect(conversationAvatar(legacy, api.base, api.bearer)).toBeNull();
  expect(conversationAvatar(direct, api.base, null)).toBeNull();
});

test('saves private preferences only via their dedicated PATCH and requires acknowledgement', async () => {
  const {request, api} = fixtureClient({pinned: true, muted: false});
  await expect(changeConversationPreferences(api, 'id/one', {pinned: true})).resolves.toEqual({pinned: true, muted: false});
  expect(request).toHaveBeenCalledWith('https://instance.example.test/api/dms/id%2Fone/preferences',
    expect.objectContaining({method: 'PATCH', body: JSON.stringify({pinned: true})}));
  const incompatible = fixtureClient({ok: true});
  await expect(changeConversationPreferences(incompatible.api, 'old', {muted: true})).rejects.toMatchObject({code: 'INVALID_RESPONSE'});
});
