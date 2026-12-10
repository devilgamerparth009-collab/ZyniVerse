import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { spacing, fontSize } from '../theme';
import { alpha, neon, space } from '../theme/cinematic';
import NeonSurface from './cinematic/NeonSurface';
import PressableScale from './PressableScale';

interface Props {
  message?: string;
  onRetry?: () => void;
}

/** Ink → Neon empty/error panel: a clean manga frame, not a bare warning. */
export default function ErrorView({ message = 'Something went wrong', onRetry }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <NeonSurface tint={neon.rose} style={styles.panel}>
        <Text style={styles.kicker}>PANEL INTERRUPTED</Text>
        <Text style={styles.icon}>⚠️</Text>
        <Text style={[styles.message, { color: colors.textMuted }]}>{message}</Text>
        {onRetry && (
          <PressableScale
            tint={neon.rose}
            onPress={onRetry}
            accessibilityLabel="Retry"
            style={[styles.retryButton, { backgroundColor: alpha(neon.rose, 0.2), borderColor: alpha(neon.rose, 0.6) }]}
          >
            <Text style={[styles.retryText, { color: neon.rose }]}>Retry →</Text>
          </PressableScale>
        )}
      </NeonSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  panel: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    padding: space.comfortable,
    gap: 8,
  },
  kicker: {
    alignSelf: 'flex-start',
    color: neon.rose,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  icon: {
    fontSize: 44,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: 'center',
  },
  retryButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  retryText: {
    fontSize: fontSize.md,
    fontWeight: '800',
  },
});
