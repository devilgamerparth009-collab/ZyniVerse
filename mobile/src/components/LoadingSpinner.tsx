import React from 'react';
import { ActivityIndicator, View, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { alpha, neon, panel } from '../theme/cinematic';

interface Props {
  size?: 'small' | 'large';
  fullScreen?: boolean;
}

export default function LoadingSpinner({ size = 'large', fullScreen = false }: Props) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.container,
        fullScreen && [styles.fullScreen, { backgroundColor: colors.background }],
      ]}
    >
      <View style={styles.frame}>
        <View pointerEvents="none" style={[styles.spine, { backgroundColor: neon.cyan }]} />
        <View pointerEvents="none" style={[styles.slash, { backgroundColor: alpha(neon.cyan, 0.7) }]} />
        <ActivityIndicator size={size} color={colors.primary} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    position: 'relative',
    minWidth: 72,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: 18,
    borderTopRightRadius: panel.notch,
    borderBottomLeftRadius: panel.notch,
    borderBottomRightRadius: 18,
    borderWidth: 1,
    borderLeftWidth: panel.spine,
    borderColor: alpha(neon.cyan, 0.3),
    backgroundColor: alpha('#0b0d17', 0.5),
  },
  spine: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    left: 0,
    width: 1.5,
  },
  slash: {
    position: 'absolute',
    top: 6,
    right: 5,
    width: 16,
    height: 1.5,
    transform: [{ rotate: `${panel.slash}deg` }],
  },
  fullScreen: {
    flex: 1,
  },
});
