import React, {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {AppText} from '../components/AppText';
import {Icon} from '../components/Icon';
import {SwitchRow} from '../components/SwitchRow';
import {useTheme} from '../theme';
import {setSettingsPresentation, useSettingsPresentation} from './presentation';

export function SettingsAppearanceControl() {
  const mode = useSettingsPresentation();
  const [problem, setProblem] = useState(false);
  return (
    <View style={styles.group}>
      <SwitchRow
        title="Advanced settings"
        subtitle={
          mode === 'advanced'
            ? 'Advanced · Show the full settings layout'
            : 'Basic · Keep less-used options collapsed'
        }
        value={mode === 'advanced'}
        onValueChange={enabled => {
          setProblem(false);
          void setSettingsPresentation(enabled ? 'advanced' : 'basic').catch(() =>
            setProblem(true),
          );
        }}
      />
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
