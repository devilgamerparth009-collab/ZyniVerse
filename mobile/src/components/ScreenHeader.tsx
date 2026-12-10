import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { alpha, isLightColor, neon, radius, space } from '../theme/cinematic';

interface Props {
  title: string;
  subtitle?: string;
  emoji?: string;
  right?: React.ReactNode;
  accent?: string;
}

/**
 * Shared premium header. Clean glass surface, simple back button, clear title.
 */
export default function ScreenHeader({ title, subtitle, emoji, right, accent }: Props) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const tint = accent || colors.primary || neon.violet;
  const isLight = isLightColor(colors.background);

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: insets.top + space.cozy,
          backgroundColor: alpha(colors.background, isLight ? 0.88 : 0.94),
          borderBottomColor: alpha(colors.border, isLight ? 0.9 : 0.5),
        },
      ]}
    >
      {navigation.canGoBack() ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={[styles.back, { backgroundColor: alpha(colors.surface, 0.9), borderColor: alpha(colors.border, 1) }]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>
      ) : (
        <View style={styles.backSpacer} />
      )}
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          {emoji ? <Text style={styles.emoji}>{emoji}</Text> : null}
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: space.comfortable,
    paddingBottom: space.cozy,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: radius.card,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backSpacer: { width: 4 },
  copy: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  emoji: { fontSize: 18 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.3, flexShrink: 1 },
  subtitle: { fontSize: 13, marginTop: 4, fontWeight: '500' },
  right: { minWidth: 42, alignItems: 'flex-end', justifyContent: 'center' },
});
