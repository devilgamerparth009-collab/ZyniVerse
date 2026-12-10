import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import PressableScale from '../PressableScale';
import { alpha, neon, radius } from '../../theme/cinematic';

interface Props {
  label: string;
  onPress?: () => void;
  tint?: string;
  variant?: 'solid' | 'ghost';
  compact?: boolean;
  accessibilityLabel?: string;
}

/** Premium pill CTA. */
export default function NeonButton({
  label,
  onPress,
  tint = neon.violet,
  variant = 'solid',
  compact = false,
  accessibilityLabel,
}: Props) {
  const solid = variant === 'solid';
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={accessibilityLabel || label}
      style={[
        styles.wrap,
        compact && styles.compact,
        solid
          ? { backgroundColor: tint, borderColor: alpha(tint, 0.7) }
          : { backgroundColor: alpha(tint, 0.08), borderColor: alpha(tint, 0.2) },
      ]}
    >
      <Text style={[styles.label, { color: solid ? '#FFFFFF' : tint }]}>{label}</Text>
      <Text style={[styles.arrow, { color: solid ? '#FFFFFF' : tint }]}>{'›'}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  compact: { paddingHorizontal: 13, paddingVertical: 8 },
  label: { fontSize: 13, fontWeight: '700', letterSpacing: 0.1 },
  arrow: { fontSize: 16, fontWeight: '700', marginTop: -1 },
});
