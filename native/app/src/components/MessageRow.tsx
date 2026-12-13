import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {Message} from '../api/types';
import {useTheme} from '../theme';
import {timeOfDay} from '../util/format';
import {AppText} from './AppText';
import {Icon} from './Icon';

export interface MessageRowProps {
  message: Message;
  /** True when the person reading wrote it. */
  isMine: boolean;
  /** True when it follows the same person closely enough to group. */
  compact: boolean;
  layout?: 'channel' | 'dm';
  onPress?: () => void;
  onPressAuthor?: (userId: string) => void;
}

/**
 * One message.
 *
 * A message is a single accessible element: the author, the time and the
 * text are read together, so a screen reader does not have to move through
 * three separate pieces to hear what was said.
 */
export function MessageRow({
  message,
  isMine,
  compact,
  layout = 'channel',
  onPress,
  onPressAuthor,
}: MessageRowProps): React.JSX.Element {
  const theme = useTheme();
  const author = message.authorDisplay || message.authorName || 'Unknown';
  const time = timeOfDay(message.createdAt);
  const bubble = layout === 'dm';

  const label = [
    author,
    time,
    message.content,
    message.attachments.length
      ? `${message.attachments.length} ${message.attachments.length === 1 ? 'attachment' : 'attachments'}`
      : '',
    message.replyCount
      ? `${message.replyCount} ${message.replyCount === 1 ? 'reply' : 'replies'}`
      : '',
  ]
    .filter(Boolean)
    .join('. ');

  const authorHeading = !compact ? (
    <Pressable
      onPress={
        message.authorId && onPressAuthor
          ? () => onPressAuthor(message.authorId as string)
          : undefined
      }
      accessibilityRole={message.authorId && onPressAuthor ? 'button' : 'text'}
      accessibilityLabel={`${author}, ${time}`}
      hitSlop={4}>
      <AppText
        variant={bubble ? 'meta' : 'heading'}
        tone={isMine ? 'brand' : 'primary'}
        numberOfLines={1}>
        {author}
      </AppText>
    </Pressable>
  ) : null;
  const content = (
    <View
      testID={bubble ? 'native-dm-bubble' : undefined}
      style={
        bubble
          ? [
              styles.bubble,
              {
                backgroundColor: isMine
                  ? theme.semantic.brandSoft
                  : theme.semantic.panel2,
                borderColor: isMine ? theme.semantic.brandLine : theme.semantic.line,
              },
              isMine ? styles.ownCorner : styles.peerCorner,
            ]
          : styles.main
      }>
      {!bubble ? authorHeading : null}
      {message.content ? (
        <AppText variant="body" style={styles.text}>
          {message.content}
        </AppText>
      ) : null}
      {message.attachments.length ? (
        <View style={styles.attachments}>
          {message.attachments.map(attachment => (
            <View
              key={attachment.id}
              style={[
                styles.attachment,
                {
                  borderColor: theme.semantic.line,
                  borderRadius: theme.radii.sm,
                  padding: theme.spacing[2],
                },
              ]}>
              <Icon name="file" size={16} color={theme.semantic.text3} />
              <AppText
                variant="meta"
                tone="muted"
                numberOfLines={1}
                style={bubble ? styles.attachmentLabel : undefined}>
                {attachment.filename || 'Attachment'}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      {message.reactions.length ? (
        <View style={styles.reactions}>
          {message.reactions.map(reaction => (
            <View
              key={reaction.emoji}
              style={[
                styles.reaction,
                {
                  borderColor: reaction.mine
                    ? theme.semantic.brandLine
                    : theme.semantic.line,
                  backgroundColor: reaction.mine
                    ? theme.semantic.brandSoft
                    : 'transparent',
                  borderRadius: theme.radii.pill,
                  paddingHorizontal: theme.spacing[2],
                },
              ]}>
              <AppText variant="micro">{reaction.emoji}</AppText>
              <AppText variant="micro" tone="muted">
                {String(reaction.count)}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      {message.editedAt ? (
        <AppText variant="micro" tone="faint">
          edited
        </AppText>
      ) : null}
      {message.replyCount ? (
        <AppText variant="meta" tone="brand">
          {message.replyCount === 1 ? '1 reply' : `${message.replyCount} replies`}
        </AppText>
      ) : null}
    </View>
  );
  const body = bubble ? (
    <View
      testID={isMine ? 'native-dm-outgoing' : 'native-dm-incoming'}
      style={[
        styles.bubbleRow,
        isMine ? styles.ownRow : styles.peerRow,
        {paddingHorizontal: theme.spacing[4], paddingTop: compact ? 2 : 8},
      ]}>
      {!compact ? (
        <View style={styles.bubbleMeta}>
          {!isMine || onPressAuthor ? authorHeading : null}
          {time ? (
            <AppText variant="micro" tone="muted">
              {time}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {content}
    </View>
  ) : (
    <View
      style={[
        styles.base,
        {paddingVertical: theme.spacing[1], paddingHorizontal: theme.spacing[4]},
      ]}>
      <View style={styles.gutter}>
        {!compact ? (
          <AppText variant="micro" tone="faint">
            {time}
          </AppText>
        ) : null}
      </View>
      {content}
    </View>
  );

  if (!onPress) {
    return (
      <View accessible accessibilityRole="text" accessibilityLabel={label}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the actions for this message"
      style={({pressed}) => (pressed ? {backgroundColor: theme.semantic.hover} : null)}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubbleRow: {
    paddingBottom: 3,
  },
  ownRow: {
    alignItems: 'flex-end',
  },
  peerRow: {
    alignItems: 'flex-start',
  },
  bubbleMeta: {
    maxWidth: '83%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 3,
  },
  bubble: {
    maxWidth: '83%',
    minWidth: 0,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 4,
  },
  ownCorner: {
    borderEndEndRadius: 6,
  },
  peerCorner: {
    borderEndStartRadius: 6,
  },
  base: {
    flexDirection: 'row',
    gap: 8,
  },
  gutter: {
    width: 52,
    alignItems: 'flex-end',
    paddingTop: 2,
  },
  main: {
    flex: 1,
    gap: 2,
  },
  text: {
    lineHeight: 21,
  },
  attachments: {
    gap: 4,
    marginTop: 4,
  },
  attachment: {
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attachmentLabel: {flexShrink: 1},
  reactions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 24,
  },
});
