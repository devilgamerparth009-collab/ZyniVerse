import React, { useEffect, useRef } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { spacing } from '../theme';
import { alpha } from '../theme/cinematic';
import { Anime } from '../types';
import { animePoster, animeTitle, formatScore, getScoreColor } from '../utils/helpers';
import SafeImage from './SafeImage';
import PosterShade from './cinematic/PosterShade';

export type RailVariant = 'trending' | 'popular' | 'seasonal' | 'topRated' | 'upcoming';

interface Props {
  title: string;
  subtitle?: string;
  data?: Anime[];
  anime?: Anime[];
  variant: RailVariant;
  accent?: string;
  onSeeAll?: () => void;
}

const META: Record<RailVariant, { eyebrow: string; emoji: string; accent: string; accent2: string; cta: string }> = {
  trending: { eyebrow: 'HOT RIGHT NOW', emoji: '🔥', accent: '#FF5FA2', accent2: '#FFB36B', cta: 'See all' },
  popular: { eyebrow: 'FAN FAVOURITES', emoji: '💖', accent: '#7C6CFF', accent2: '#35C7FF', cta: 'See all' },
  seasonal: { eyebrow: 'THIS SEASON', emoji: '✨', accent: '#35C7FF', accent2: '#7ED9B0', cta: 'See all' },
  topRated: { eyebrow: 'HALL OF FAME', emoji: '👑', accent: '#FFBF69', accent2: '#FF8FB7', cta: 'See all' },
  upcoming: { eyebrow: 'COMING SOON', emoji: '🌸', accent: '#8B7CFF', accent2: '#FF5FA2', cta: 'See all' },
};

function RailCard({ anime, index, variant, accent }: { anime: Anime; index: number; variant: RailVariant; accent: string }) {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const enter = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const title = animeTitle(anime);
  const score = anime.averageScore;
  const width = variant === 'trending' ? 150 : 140;

  useEffect(() => {
    if (reducedMotion) { enter.setValue(1); return; }
    Animated.timing(enter, { toValue: 1, duration: 420, delay: Math.min(index, 8) * 45, useNativeDriver: true }).start();
  }, [enter, index, reducedMotion]);

  const pressIn = () => !reducedMotion && Animated.spring(scale, { toValue: 0.96, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const pressOut = () => !reducedMotion && Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 5 }).start();

  return (
    <Animated.View style={{ width, marginRight: 14, opacity: enter, transform: [{ scale }, { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
      <TouchableOpacity activeOpacity={1} onPressIn={pressIn} onPressOut={pressOut} onPress={() => navigation.navigate('AnimeDetail', { id: anime.id, title })}>
        <View style={[styles.card, { height: width * 1.45, backgroundColor: colors.surfaceLight, borderColor: alpha(accent, 0.18) }]}>
          <SafeImage uri={animePoster(anime)} fallbackLabel={title} style={styles.image} accessibilityLabel={title} />
          <PosterShade tint="#160E22" opacity={0.95} start={0.32} />
          <View style={styles.cardTop}>
            <View style={[styles.rankPill, { borderColor: alpha(accent, 0.55) }]}>
              <Text style={[styles.rankText, { color: '#FFFFFF' }]}>#{index + 1}</Text>
            </View>
            {score ? (
              <View style={[styles.scorePill, { borderColor: alpha(getScoreColor(score), 0.8) }]}>
                <Text style={[styles.scoreText, { color: getScoreColor(score) }]}>★ {formatScore(score)}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.cardBottom}>
            <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
            <Text style={styles.cardMeta} numberOfLines={1}>{anime.episodes ? `${anime.episodes} eps` : anime.status || 'Anime'}</Text>
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

export default function ShowcaseRail({ title, subtitle, data, anime, variant, accent, onSeeAll }: Props) {
  const { colors } = useTheme();
  const meta = META[variant];
  const accentColor = accent || meta.accent;
  const items = data ?? anime ?? [];
  if (items.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.iconBadge, { backgroundColor: alpha(accentColor, 0.12) }]}>
            <Text style={styles.icon}>{meta.emoji}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: accentColor }]}>{meta.eyebrow}</Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
            {subtitle ? <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
        </View>
        {onSeeAll ? (
          <TouchableOpacity onPress={onSeeAll} style={[styles.seeAll, { backgroundColor: alpha(accentColor, 0.1), borderColor: alpha(accentColor, 0.18) }]}>
            <Text style={[styles.seeAllText, { color: accentColor }]}>{meta.cta} →</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll} decelerationRate="fast">
        {items.slice(0, 12).map((item, index) => (
          <RailCard key={`${variant}-${item.id}-${index}`} anime={item} index={index} variant={variant} accent={accentColor} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 26 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.md, marginBottom: 14 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  iconBadge: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 20 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 24, fontWeight: '900', letterSpacing: -0.6, marginTop: 2 },
  subtitle: { fontSize: 12, marginTop: 2 },
  seeAll: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, marginLeft: 10 },
  seeAllText: { fontSize: 12, fontWeight: '800' },
  scroll: { paddingLeft: spacing.md, paddingRight: 6 },
  card: { borderRadius: 24, overflow: 'hidden', borderWidth: 1 },
  image: { width: '100%', height: '100%' },
  cardTop: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', justifyContent: 'space-between' },
  rankPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1, backgroundColor: 'rgba(14,9,22,0.68)' },
  rankText: { fontSize: 10, fontWeight: '900' },
  scorePill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 999, borderWidth: 1, backgroundColor: 'rgba(14,9,22,0.62)' },
  scoreText: { fontSize: 10, fontWeight: '800' },
  cardBottom: { position: 'absolute', left: 12, right: 12, bottom: 12 },
  cardTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', lineHeight: 19 },
  cardMeta: { color: 'rgba(255,255,255,0.8)', fontSize: 11, marginTop: 4, fontWeight: '600' },
});
