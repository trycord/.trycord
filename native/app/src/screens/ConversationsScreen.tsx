import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Image, Modal, Pressable, RefreshControl, StyleSheet, View} from 'react-native';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';

import {endpoints} from '../api';
import {describeError} from '../api/errors';
import type {Conversation, ConversationPreferences} from '../api/types';
import {AppText, Avatar, Button, EmptyState, ErrorNotice, IconButton, Screen} from '../components';
import {RootParamList} from '../navigation/types';
import {REALTIME_EVENTS} from '../realtime/socket';
import {useSession} from '../session/SessionProvider';
import {useTheme} from '../theme';
import {relativeTime} from '../util/format';
import {conversationAvatar, conversationPreview, conversationTitle} from './conversationInbox';

function InboxAvatar({item, base, bearer}: {item: Conversation; base: string; bearer: string | null}) {
  const source = conversationAvatar(item, base, bearer);
  const [failed, setFailed] = useState<string | null>(null);
  if (!source || failed === source.uri) return <Avatar name={conversationTitle(item)} size={49} decorative />;
  return <Image source={source} accessible={false} style={styles.avatar} onError={() => setFailed(source.uri)} />;
}

export function ConversationsScreen(): React.JSX.Element {
  const theme = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootParamList>>();
  const {api, realtime} = useSession();
  const generation = useRef(0);

  const [rows, setRows] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openOptions, setOpenOptions] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const request = ++generation.current;
    try {
      const list = await endpoints.conversations(api);
      if (request !== generation.current) return;
      setRows(list);
      setError(null);
    } catch (caught) {
      if (request === generation.current) setError(describeError(caught));
    } finally {
      if (request === generation.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [api]);

  // A refresh on return updates unread marks but does not unmount the list
  // or replace existing rows with a loading screen, preserving its scroll.
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    const off = realtime.on(REALTIME_EVENTS.DM_MESSAGE, () => { void load(); });
    return () => { ++generation.current; off(); };
  }, [realtime, load]);

  function open(item: Conversation): void {
    navigation.navigate('Conversation', {kind: 'dm', targetId: item.id, title: conversationTitle(item)});
  }

  function showOptions(id: string) {
    setOptionsError(null);
    setOpenOptions(id);
  }

  async function changePreferences(item: Conversation, update: Partial<ConversationPreferences>) {
    if (changing || !item.preferences) return;
    setChanging(true);
    setOptionsError(null);
    try {
      const preferences = await endpoints.changeConversationPreferences(api, item.id, update);
      setRows(previous => previous.map(row => row.id === item.id ? {...row, preferences} : row));
      setOpenOptions(null);
      void load(); // Use server ordering rather than an invented local pin list.
    } catch (failure) {
      setOptionsError(describeError(failure));
    } finally { setChanging(false); }
  }

  const options = rows.find(row => row.id === openOptions);
  return (
    <Screen>
      <View style={[styles.heading, {paddingHorizontal: theme.spacing[4], borderColor: theme.semantic.line}]}>
        <AppText variant="body" style={{fontWeight: '700', fontSize: theme.typeScale.h1}} accessibilityRole="header">Messages</AppText>
        <AppText variant="meta" tone="muted">Direct and group conversations</AppText>
      </View>
      <FlatList
        testID="native-inbox-list"
        data={rows}
        keyExtractor={item => item.id}
        contentContainerStyle={rows.length ? undefined : styles.empty}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {
          setRefreshing(true);
          void load();
        }} tintColor={theme.semantic.brand} colors={[theme.semantic.brand]} />}
        ListHeaderComponent={error && rows.length ? <View style={styles.notice}>
          <ErrorNotice message={error} onRetry={() => void load()} />
        </View> : null}
        ListEmptyComponent={loading ? <View style={styles.empty}>
          <ActivityIndicator color={theme.semantic.brand} accessibilityLabel="Loading messages" />
        </View> : error ? <View style={styles.notice}>
          <ErrorNotice message={error} onRetry={() => void load()} />
        </View> : <EmptyState icon="message" title="No conversations yet"
          text="When someone messages you, the conversation appears here." />}
        renderItem={({item}) => {
          const title = conversationTitle(item);
          const text = conversationPreview(item);
          const time = relativeTime(item.lastMessageAt);
          const unread = item.unreadCount > 0;
          const state = [item.preferences?.pinned ? 'Pinned' : '', item.preferences?.muted ? 'Muted' : ''].filter(Boolean).join(', ');
          const label = [title, text, time, unread ? item.unreadCount + ' unread' : '', state].filter(Boolean).join(', ');
          return <View style={[styles.item, {paddingHorizontal: theme.spacing[3], borderColor: theme.semantic.line}]}>
            <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens the conversation"
              onPress={() => open(item)} onLongPress={item.preferences ? () => showOptions(item.id) : undefined}
              style={({pressed}) => [styles.row, pressed && {backgroundColor: theme.semantic.panel2}]}>
              <InboxAvatar item={item} base={api.base} bearer={api.bearer} />
              <View style={styles.copy}>
                <AppText variant="body" numberOfLines={1} style={{fontWeight: unread ? '700' : '400'}}>{title}</AppText>
                <AppText variant="meta" tone="muted" numberOfLines={1}>{text}</AppText>
              </View>
              <View style={styles.trailing}>
                {time ? <AppText variant="micro" tone="muted" numberOfLines={1}>{time}</AppText> : null}
                {unread ? <View testID={'unread-' + item.id} style={[styles.dot, {backgroundColor: theme.semantic.brand}]} /> : null}
                {state ? <AppText variant="micro" tone="muted" numberOfLines={1}>{state}</AppText> : null}
              </View>
            </Pressable>
            {item.preferences ? <IconButton icon="more-vertical" label={'Options for ' + title} size={19} onPress={() => showOptions(item.id)} /> : null}
          </View>;
        }}
      />
      <Modal visible={!!options?.preferences} transparent animationType="none"
        onRequestClose={() => { if (!changing) setOpenOptions(null); }}>
        {options?.preferences ? <View style={styles.modalBackdrop}>
          <View accessibilityViewIsModal style={[styles.menu, {backgroundColor: theme.semantic.panel, borderRadius: theme.radii.lg}]}>
            <AppText variant="body" style={{fontSize: theme.typeScale.h2, fontWeight: '600'}} accessibilityRole="header">{conversationTitle(options)}</AppText>
            {optionsError ? <ErrorNotice message={optionsError} /> : null}
            <Button disabled={changing} variant="secondary" label={options.preferences.pinned ? 'Unpin conversation' : 'Pin conversation'}
              onPress={() => void changePreferences(options, {pinned: !options.preferences?.pinned})} />
            <Button disabled={changing} variant="secondary" label={options.preferences.muted ? 'Unmute notifications' : 'Mute notifications'}
              onPress={() => void changePreferences(options, {muted: !options.preferences?.muted})} />
            <Button disabled={changing} variant="secondary" label="Cancel" onPress={() => setOpenOptions(null)} />
          </View>
        </View> : null}
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: {paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, gap: 3},
  item: {flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth},
  row: {flex: 1, minWidth: 0, minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 3},
  avatar: {width: 49, height: 49, borderRadius: 25},
  copy: {flex: 1, minWidth: 0, gap: 4},
  trailing: {alignItems: 'flex-end', maxWidth: '36%', gap: 4},
  dot: {borderRadius: 5, width: 9, height: 9},
  empty: {flexGrow: 1, justifyContent: 'center'},
  notice: {margin: 12},
  modalBackdrop: {flex: 1, justifyContent: 'center', padding: 18, backgroundColor: '#0009'},
  menu: {padding: 16, gap: 10},
});
