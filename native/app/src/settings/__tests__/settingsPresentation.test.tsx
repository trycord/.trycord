import React from 'react';
import {Pressable, View} from 'react-native';
import {ListRow, Section, SwitchRow, TextField} from '../../components';
import {SettingsScreen} from '../../screens/SettingsScreen';
import {SecuritySettingsScreen} from '../../screens/SecuritySettingsScreen';
import {asyncStorageStore} from '../../storage/asyncStorage';
import {createMemoryStore} from '../../storage/localStore';
import {
  createSettingsPresentation,
  SETTINGS_PRESENTATION_KEY,
  setSettingsPresentation,
} from '../presentation';

const renderer = require('react-test-renderer');
const {act} = renderer;
const mockNavigate = jest.fn();
const mockSignOut = jest.fn();
const mockApi = {};
const mockSession = {
  api: mockApi,
  instance: {name: 'Fixture instance', url: 'https://fixture.native.test'},
  user: {username: 'ada', email: 'private@example.test', emailVerified: true},
  signOut: mockSignOut,
  realtimeStatus: 'online',
};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
}));
jest.mock('../../session/SessionProvider', () => ({useSession: () => mockSession}));
jest.mock('../../api', () => ({
  endpoints: {
    sessions: async () => [{jti: 'only', userAgent: 'Fixture device'}],
    twoFactorStatus: async () => ({enabled: true}),
  },
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: () => null,
  Circle: () => null,
  Path: () => null,
  Rect: () => null,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
}));

test('a fresh installation starts Basic and restores its own saved mode without writing on startup', async () => {
  const storage = createMemoryStore();
  const first = createSettingsPresentation(storage);
  expect(first.current()).toBe('basic');
  await first.load();
  expect(await storage.get(SETTINGS_PRESENTATION_KEY)).toBeNull();
  await Promise.all([first.set('advanced'), first.set('basic'), first.set('advanced')]);
  const restarted = createSettingsPresentation(storage);
  await restarted.load();
  expect(restarted.current()).toBe('advanced');
});

test('native Settings toggles the persisted view without changing canonical routes or a draft security field', async () => {
  let screen: any;
  await act(async () => {
    await setSettingsPresentation('basic');
    screen = renderer.create(
      <>
        <SettingsScreen />
        <SecuritySettingsScreen />
      </>,
    );
  });
  const button = (label: string) =>
    screen.root
      .findAllByType(Pressable)
      .find((node: any) => node.props.accessibilityLabel === label);
  const control = () =>
    screen.root
      .findAllByType(TextField)
      .find((node: any) => node.props.testID === 'security-current-password');
  const appearance = screen.root
    .findAllByType(Section)
    .find((node: any) => node.props.title === 'Appearance');
  const modeSwitch = appearance.findByType(SwitchRow);
  expect(modeSwitch.props.title).toBe('Advanced settings');
  expect(modeSwitch.props.value).toBe(false);
  expect(
    screen.root
      .findAllByType(SwitchRow)
      .filter((node: any) => node.props.title === 'Advanced settings'),
  ).toHaveLength(1);
  expect(button('Basic settings')).toBeUndefined();
  expect(button('Advanced settings')).toBeUndefined();
  expect(button('Connection and account details').props.accessibilityState.expanded).toBe(
    false,
  );
  expect(button('Password options').props.accessibilityState.expanded).toBe(false);
  expect(
    screen.root
      .findAllByType(View)
      .some(
        (node: any) => node.props.importantForAccessibility === 'no-hide-descendants',
      ),
  ).toBe(true);
  const security = screen.root
    .findAllByType(ListRow)
    .find((node: any) => node.props.title === 'Security');
  act(() => security.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('SecuritySettings');
  act(() => button('Password options').props.onPress());
  expect(button('Password options').props.accessibilityState.expanded).toBe(true);
  act(() => control().props.onChangeText('pending-local-draft'));
  await act(async () => modeSwitch.props.onValueChange(true));
  expect(await asyncStorageStore.get(SETTINGS_PRESENTATION_KEY)).toBe('advanced');
  expect(button('Password options')).toBeUndefined();
  expect(control().props.value).toBe('pending-local-draft');
  const account = screen.root
    .findAllByType(ListRow)
    .find((node: any) => node.props.title === 'Account');
  act(() => account.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('AccountSettings');
  expect(mockSignOut).not.toHaveBeenCalled();
  await act(async () => modeSwitch.props.onValueChange(false));
  expect(await asyncStorageStore.get(SETTINGS_PRESENTATION_KEY)).toBe('basic');
  expect(control().props.value).toBe('pending-local-draft');
  await act(async () => screen.unmount());
});
