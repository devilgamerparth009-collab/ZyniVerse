import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { alpha, neon, space } from '../../theme/cinematic';

interface Props {
  /** Small uppercase label above the title. */
  eyebrow?: string;
  title: string;
  subtitle?: string;
  tint?: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Consistent premium section header. */
export default function SectionHeading({
  eyebrow,
  title,
  subtitle,
  tint = neon.violet,
  actionLabel,
  onAction,
}: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={styles.copy}>
        {!!eyebrow && (
          <View style={styles.eyebrowRow}>
            <View style={[styles.dot, { backgroundColor: tint }]} />
            <Text style={[styles.eyebrow, { color: tint }]}>{eyebrow}</Text>
          </View>
        )}
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!onAction && !!actionLabel && (
        <TouchableOpacity
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={onAction}
          style={[styles.action, { borderColor: alpha(tint, 0.25), backgroundColor: alpha(tint, 0.08) }]}
        >
          <Text style={[styles.actionText, { color: tint }]}>{actionLabel}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.cozy,
    paddingHorizontal: space.comfortable,
    marginBottom: space.tight + 2,
  },
  copy: { flex: 1 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  eyebrow: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { fontSize: 12, marginTop: 3 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionText: { fontSize: 12, fontWeight: '700' },
});
