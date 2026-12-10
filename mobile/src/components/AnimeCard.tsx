import React, { useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Animated } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { spacing, fontSize } from '../theme';
import { alpha } from '../theme/cinematic';
import { Anime } from '../types';
import { animePoster, animeTitle, formatScore, getScoreColor } from '../utils/helpers';
import SafeImage from './SafeImage';
import PosterShade from './cinematic/PosterShade';

const SCREEN_WIDTH = Dimensions.get('window').width;
export const GRID_CARD_WIDTH = (SCREEN_WIDTH - spacing.md * 2 - 12) / 2;

interface Props {
  anime: Anime;
  width?: number;
  compact?: boolean;
  showScore?: boolean;
}

export default function AnimeCard({ anime, width, compact = false, showScore = true }: Props) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const cardWidth = width ?? (compact ? 132 : GRID_CARD_WIDTH);
  const title = animeTitle(anime);
  const imageUrl = animePoster(anime);
  const score = anime.averageScore;
  const scale = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  const pressIn = () => {
    if (reducedMotion) return;
    Animated.parallel([
      Animated.spring(scale, { toValue: 0.96, useNativeDriver: true, speed: 50, bounciness: 0 }),
      Animated.timing(lift, { toValue: 1, duration: 120, useNativeDriver: true }),
    ]).start();
  };

  const pressOut = () => {
    if (reducedMotion) { scale.setValue(1); lift.setValue(0); return; }
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 22, bounciness: 5 }),
      Animated.timing(lift, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start();
  };

  return (
    <Animated.View style={{ width: cardWidth, transform: [{ scale }, { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -2] }) }] }}>
      <TouchableOpacity
        style={styles.container}
        activeOpacity={1}
        onPressIn={pressIn}
        onPressOut={pressOut}
        onPress={() => navigation.navigate('AnimeDetail', { id: anime.id, title })}
      >
        <View style={[styles.imageWrapper, { height: cardWidth * 1.48, backgroundColor: colors.surfaceLight, borderColor: alpha(colors.primary, 0.12), shadowColor: colors.primary }]}>
          <SafeImage uri={imageUrl} fallbackLabel={title} style={styles.image} accessibilityLabel={title} />
          <PosterShade tint="#190F26" opacity={0.94} />
          <View style={styles.topRow}>
            {anime.format ? (
              <View style={styles.formatBadge}>
                <Text style={styles.formatText}>{anime.format}</Text>
              </View>
            ) : <View />}
            {showScore && score ? (
              <View style={[styles.scoreBadge, { borderColor: alpha(getScoreColor(score), 0.8) }]}>
                <Text style={[styles.scoreText, { color: getScoreColor(score) }]}>★ {formatScore(score)}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.bottomOverlay}>
            <Text style={styles.overlayMeta} numberOfLines={1}>
              {(anime.episodes ? `${anime.episodes} eps` : anime.status || 'Anime') + (anime.seasonYear ? ` • ${anime.seasonYear}` : '')}
            </Text>
          </View>
        </View>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{title}</Text>
        <View style={styles.ctaRow}>
          <View style={[styles.ctaPill, { backgroundColor: alpha(colors.primary, 0.1) }]}>
            <Text style={[styles.ctaText, { color: colors.primary }]}>Open</Text>
          </View>
          <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>{anime.genres?.[0] || 'Discover now'}</Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.lg },
  imageWrapper: {
    width: '100%',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
  },
  image: { width: '100%', height: '100%' },
  topRow: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scoreBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1, backgroundColor: 'rgba(16,10,24,0.62)' },
  scoreText: { fontSize: 11, fontWeight: '800' },
  formatBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(16,10,24,0.62)' },
  formatText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3, color: '#FFFFFF' },
  bottomOverlay: { position: 'absolute', left: 10, right: 10, bottom: 10 },
  overlayMeta: { color: 'rgba(255,255,255,0.92)', fontSize: 11, fontWeight: '700' },
  title: { fontSize: 14, fontWeight: '800', marginTop: 10, lineHeight: 20, letterSpacing: -0.2 },
  ctaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  ctaPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  ctaText: { fontSize: 10, fontWeight: '800' },
  meta: { fontSize: 11, flex: 1 },
});
