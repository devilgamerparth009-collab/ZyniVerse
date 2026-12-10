import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { alpha, inkPanel, isLightColor, lift, neon } from '../../theme/cinematic';

interface Props {
  children?: React.ReactNode;
  /** Accent tint for active/border emphasis. */
  tint?: string;
  /** Slightly stronger emphasis (selected / featured panels). */
  active?: boolean;
  /** Show a subtle top highlight. */
  highlight?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Premium glass surface used across the app.
 * Clean rounded frosted card with soft depth and subtle accent.
 */
export default function NeonSurface({
  children,
  tint = neon.violet,
  active = false,
  highlight = true,
  style,
}: Props) {
  const { colors } = useTheme();
  const isLight = isLightColor(colors.background);
  return (
    <View
      style={[
        styles.surface,
        inkPanel(colors, tint, active),
        lift(isLight ? '#98A2B3' : tint, isLight ? (active ? 0.14 : 0.08) : (active ? 0.22 : 0.14), active ? 10 : 6),
        style,
      ]}
    >
      {highlight ? (
        <View
          pointerEvents="none"
          style={[styles.highlight, { backgroundColor: alpha(isLight ? '#FFFFFF' : tint, isLight ? 0.95 : 0.25) }]}
        />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    position: 'relative',
    overflow: 'hidden',
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 1,
  },
});
