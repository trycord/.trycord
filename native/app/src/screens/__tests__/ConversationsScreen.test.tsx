import React from 'react';
import {FlatList, Pressable} from 'react-native';
import {ConversationsScreen} from '../ConversationsScreen';
import {ConversationScreen} from '../ConversationScreen';
import {Composer} from '../../components';
import {normalizeConversation} from '../../api/normalize';
import {draftStoreFor} from '../../storage/draftStore';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {AppStackParamList} from '../../navigation/types';

const renderer = require('react-test-renderer');
const {act} = renderer;
const mockNavigate = jest.fn();
const mockList = jest.fn();
const mockPreferences = jest.fn();
const mockOrigin = 'https://fixture.native.test';
const mockSession = {
  api: {base: mockOrigin, bearer: 'test-token'},
  instance: {origin: mockOrigin},
  user: {id: 'viewer'},
  realtimeStatus: 'connected',
  realtime: {
    on: () => () => undefined, joinConversation: jest.fn(), leaveConversation: jest.fn(),
  },
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));
jest.mock('../../session/SessionProvider', () => ({useSession: () => mockSession}));
jest.mock('../../api', () => ({endpoints: {
  conversations: (...args: unknown[]) => mockList(...args),
  changeConversationPreferences: (...args: unknown[]) => mockPreferences(...args),
  directMessages: async () => [],
  markConversationRead: async () => ({}),
}}));
jest.mock('react-native-svg', () => ({
  __esModule: true, default: () => null, Circle: () => null, Path: () => null, Rect: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

const row = normalizeConversation({
  id: 'one', peer: {id: 'p', username: 'nic', displayName: 'Nic'}, unreadCount: 2, pinned: false, muted: false,
  lastMessage: {id: 'm', createdAt: '2026-12-01T10:00:00Z', content: 'Hello in the native inbox'},
})!;

beforeEach(() => {
  mockNavigate.mockClear();
  mockList.mockReset().mockResolvedValue([row]);
  mockPreferences.mockReset().mockResolvedValue({pinned: true, muted: false});
});

test('the native list opens the full-screen conversation, and refresh leaves the list mounted', async () => {
  let screen: any;
  await act(async () => { screen = renderer.create(<ConversationsScreen />); });
  const list = screen.root.findByType(FlatList);
  const target = screen.root.findAllByType(Pressable).find((node: any) => node.props.accessibilityLabel?.startsWith('Nic,'));
  expect(target.props.accessibilityLabel).toMatch(/Nic, Hello in the native inbox, .*2 unread/);
  await act(async () => target.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('Conversation', {kind: 'dm', targetId: 'one', title: 'Nic'});
  await act(async () => list.props.refreshControl.props.onRefresh());
  expect(screen.root.findByType(FlatList).instance).toBe(list.instance);
  expect(mockList).toHaveBeenCalledTimes(2);
  await act(async () => screen.unmount());
});

test('native pin affordance awaits confirmation; old instances do not offer it', async () => {
  let screen: any;
  await act(async () => { screen = renderer.create(<ConversationsScreen />); });
  const button = (label: string) => screen.root.findAllByType(Pressable).find((node: any) => node.props.accessibilityLabel === label);
  await act(async () => button('Options for Nic').props.onPress());
  mockPreferences.mockRejectedValueOnce(new Error('Could not save this setting'));
  await act(async () => button('Pin conversation').props.onPress());
  expect(mockPreferences).toHaveBeenCalledWith(mockSession.api, 'one', {pinned: true});
  expect(button('Pin conversation')).toBeTruthy();
  await act(async () => button('Cancel').props.onPress());
  mockList.mockResolvedValue([{...row, preferences: undefined}]);
  await act(async () => screen.root.findByType(FlatList).props.refreshControl.props.onRefresh());
  expect(button('Options for Nic')).toBeUndefined();
  await act(async () => screen.unmount());
});

test('backing out immediately flushes the draft and keeps different chats isolated', async () => {
  await draftStoreFor(mockOrigin).clear();
  let screen: any;
  const props = (targetId: string): NativeStackScreenProps<AppStackParamList, 'Conversation'> => ({
    route: {key: targetId, name: 'Conversation', params: {targetId, kind: 'dm', title: targetId}},
    navigation: {} as NativeStackScreenProps<AppStackParamList, 'Conversation'>['navigation'],
  });
  await act(async () => { screen = renderer.create(<ConversationScreen {...props('one')} />); });
  act(() => {
    screen.root.findByType(Composer).props.onChangeText('This draft should survive an immediate back');
    screen.unmount();
  });
  await act(async () => { screen = renderer.create(<ConversationScreen {...props('two')} />); });
  expect(screen.root.findByType(Composer).props.value).toBe('');
  await act(async () => screen.unmount());
  await act(async () => { screen = renderer.create(<ConversationScreen {...props('one')} />); });
  expect(screen.root.findByType(Composer).props.value).toBe('This draft should survive an immediate back');
  await act(async () => screen.unmount());
});
