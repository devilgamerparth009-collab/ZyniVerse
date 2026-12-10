import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { spacing, fontSize } from '../theme';
import { alpha, neon, panel } from '../theme/cinematic';
import { Anime } from '../types';
import AnimeCard from './AnimeCard';
import FadeInView from './FadeInView';

interface Props {
  title: string;
  anime: Anime[];
  onSeeAll?: () => void;
  compact?: boolean;
}

export default function AnimeRow({ title, anime, onSeeAll, compact = false }: Props) {
  const { colors } = useTheme();
  if (!anime || anime.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View pointerEvents="none" style={[styles.spine, { backgroundColor: neon.cyan }]} />
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        {onSeeAll && (
          <TouchableOpacity onPress={onSeeAll} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.seeAll, { color: colors.primary }]}>See All →</Text>
          </TouchableOpacity>
        )}
        <View pointerEvents="none" style={[styles.slash, { backgroundColor: alpha(neon.cyan, 0.5) }]} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        decelerationRate="fast"
      >
        {anime.map((item, index) => (
          <FadeInView
            key={item.id}
            delay={Math.min(index * 35, 280)}
            offset={10}
            duration={380}
          >
            <AnimeCard anime={item} compact={compact} width={compact ? 118 : 132} />
          </FadeInView>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingLeft: spacing.md + 8,
    marginBottom: spacing.sm,
    position: 'relative',
  },
  spine: {
    position: 'absolute',
    left: spacing.md,
    top: 2,
    bottom: 2,
    width: 2,
  },
  slash: {
    position: 'absolute',
    right: spacing.md,
    top: 0,
    width: 18,
    height: 1.5,
    transform: [{ rotate: `${panel.slash}deg` }],
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: '700',
  },
  seeAll: {
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
  },
});
