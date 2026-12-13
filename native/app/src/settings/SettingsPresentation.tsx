import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {AppText} from '../components/AppText';
import {Icon} from '../components/Icon';
import {useTheme} from '../theme';
import {setSettingsPresentation, useSettingsPresentation} from './presentation';

export function SettingsModeControl() {
  const mode = useSettingsPresentation();
  const theme = useTheme();
  const [problem, setProblem] = useState(false);
  return (
    <View style={styles.group}>
      <AppText variant="meta" tone="muted">
        Settings view
      </AppText>
      <View style={[styles.options, {borderColor: theme.semantic.line}]}>
        {(['basic', 'advanced'] as const).map(value => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{selected: mode === value}}
            accessibilityLabel={
              value === 'basic' ? 'Basic settings' : 'Advanced settings'
            }
            onPress={() => {
              setProblem(false);
              void setSettingsPresentation(value).catch(() => setProblem(true));
            }}
            style={[
              styles.option,
              {backgroundColor: mode === value ? theme.semantic.panel2 : 'transparent'},
            ]}>
            <AppText variant="body" style={{fontWeight: mode === value ? '600' : '400'}}>
              {value === 'basic' ? 'Basic' : 'Advanced'}
            </AppText>
          </Pressable>
        ))}
      </View>
      {problem ? (
        <AppText variant="meta" tone="danger" accessibilityRole="alert">
          Couldn’t save this view for the next launch.
        </AppText>
      ) : null}
    </View>
  );
}

export function AdvancedSettings({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const mode = useSettingsPresentation();
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const showing = mode === 'advanced' || expanded;
  return (
    <View style={styles.group}>
      {mode === 'basic' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{expanded}}
          accessibilityLabel={title}
          onPress={() => setExpanded(value => !value)}
          style={[
            styles.disclosure,
            {borderColor: theme.semantic.line, backgroundColor: theme.semantic.panel},
          ]}>
          <AppText variant="body" style={{flex: 1, minWidth: 0}}>
            {title}
          </AppText>
          <Icon
            name={expanded ? 'chevron-down' : 'chevron-right'}
            size={16}
            color={theme.semantic.text2}
          />
        </Pressable>
      ) : null}
      <View
        style={showing ? styles.group : styles.hidden}
        accessibilityElementsHidden={!showing}
        importantForAccessibility={showing ? 'auto' : 'no-hide-descendants'}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: {gap: 8},
  options: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
  },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  disclosure: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 48,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
  },
  hidden: {display: 'none'},
});
