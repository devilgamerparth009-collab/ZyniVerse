import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  Image,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api, getCurrentUser } from '../services/api';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { LeaderboardEntry } from '../types';
import ScreenHeader from '../components/ScreenHeader';
import FadeInView from '../components/FadeInView';
import ErrorView from '../components/ErrorView';
import { spacing, fontSize, borderRadius } from '../theme';
import { alpha, auraTint, ink, neon, panel } from '../theme/cinematic';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';

const LEADERBOARD_CACHE_TTL = 3 * 60_000;
type LeaderboardBundle = { entries: LeaderboardEntry[]; total: number; myId: string | null };

function InkMarks({ tint, hero = false, foil = false }: { tint: string; hero?: boolean; foil?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <View
        style={[
          styles.inkSpine,
          {
            backgroundColor: alpha(tint, hero ? 1 : 0.72),
            width: hero ? panel.spine + 1 : panel.spine,
          },
        ]}
      />
      <View
        style={[
          styles.inkSlash,
          hero && styles.heroSlash,
          {
            backgroundColor: alpha(ink.line, hero ? 0.72 : 0.38),
            width: hero ? 58 : 30,
            transform: [{ rotate: `${panel.slash}deg` }],
          },
        ]}
      />
      {foil ? (
        <View
          style={[
            styles.foilSlash,
            { backgroundColor: alpha(tint, 0.85), transform: [{ rotate: `${panel.slash}deg` }] },
          ]}
        />
      ) : null}
    </View>
  );
}

function PodiumCard({
  entry,
  place,
  color,
  height,
  tint,
  colors,
  isMe,
}: {
  entry?: LeaderboardEntry;
  place: number;
  color: string;
  height: number;
  tint: string;
  colors: any;
  isMe: boolean;
}) {
  const grow = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      grow.setValue(1);
      return;
    }
    Animated.spring(grow, { toValue: 1, useNativeDriver: false, friction: 7, tension: 50 }).start();
  }, [grow, reducedMotion]);

  const blockHeight = grow.interpolate({ inputRange: [0, 1], outputRange: [0, height] });

  if (!entry) {
    return <View style={styles.podiumSlot} />;
  }

  return (
    <View style={styles.podiumSlot}>
      <Animated.View style={{ transform: [{ scale: grow }] }}>
        {entry.avatar ? (
          <Image
            source={{ uri: entry.avatar }}
            style={[styles.podiumAvatar, { borderColor: color }]}
          />
        ) : (
          <View
            style={[
              styles.podiumAvatar,
              { borderColor: color, backgroundColor: `${color}33`, alignItems: 'center', justifyContent: 'center' },
            ]}
          >
            <Text style={{ color, fontWeight: '900', fontSize: 22 }}>
              {entry.username?.[0]?.toUpperCase() || '?'}
            </Text>
          </View>
        )}
      </Animated.View>
      <Text style={[styles.podiumName, { color: colors.text }]} numberOfLines={1}>
        {entry.username}
      </Text>
      <Text style={[styles.podiumPoints, { color }]}>{entry.points.toLocaleString()}</Text>
      <Animated.View style={[styles.podiumBlock, { backgroundColor: `${color}2a`, borderColor: color, height: blockHeight }]}>
        <Text style={[styles.podiumPlace, { color }]}>{place === 1 ? '👑' : `#${place}`}</Text>
      </Animated.View>
      {isMe && <Text style={[styles.youTag, { color: tint }]}>YOU</Text>}
    </View>
  );
}

export default function LeaderboardScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const tint = isLaunch ? '#22d3ee' : colors.primary;

  const { signedIn } = useSocialAuth();
  const cacheKey = `leaderboard:${signedIn ? 'in' : 'out'}:v1`;
  const cached = useRef(getScreenCache<LeaderboardBundle>(cacheKey, LEADERBOARD_CACHE_TTL)).current;
  const [entries, setEntries] = useState<LeaderboardEntry[]>(cached?.entries ?? []);
  const [total, setTotal] = useState(cached?.total ?? 0);
  const [myId, setMyId] = useState<string | null>(cached?.myId ?? null);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async (): Promise<LeaderboardBundle> => {
    const [data, user] = await Promise.all([
      api.fun.leaderboard(100, 0),
      getCurrentUser().catch(() => null),
    ]);
    return { entries: data.entries || [], total: data.total || 0, myId: user?.id || null };
  }, []);

  const loadCached = useCachedLoader<LeaderboardBundle>(cacheKey, fetchLeaderboard, LEADERBOARD_CACHE_TTL);

  const load = useCallback(
    async (force = false) => {
      setError(null);
      try {
        const { data } = await loadCached(force);
        setEntries(data.entries);
        setTotal(data.total);
        setMyId(data.myId);
      } catch {
        setError('Could not load the leaderboard.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadCached]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    void load(true);
  };

  const myRank = myId ? entries.findIndex((e) => e.userId === myId) + 1 : 0;
  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={tint} tintAlt={auraTint(myRank || 1)} intensity={0.9} />
      <ScreenHeader title="Leaderboard" emoji="🏆" subtitle="The most active fans on ZyniVerse" accent={tint} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tint} size="large" />
        </View>
      ) : error ? (
        <ErrorView message={error} onRetry={load} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} />
          }
        >
          {/* Podium */}
          <FadeInView delay={20} duration={480} from="right">
            <NeonSurface tint={tint} active style={[styles.podium, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <InkMarks tint={tint} hero foil />
              <Text style={[styles.podiumKicker, { color: tint }]}>HALL OF FAME</Text>
            <View style={styles.podiumRow}>
              <PodiumCard
                entry={top3[1]}
                place={2}
                color="#c0c0c0"
                height={78}
                tint={tint}
                colors={colors}
                isMe={!!top3[1] && top3[1].userId === myId}
              />
              <PodiumCard
                entry={top3[0]}
                place={1}
                color={neon.amber}
                height={112}
                tint={tint}
                colors={colors}
                isMe={!!top3[0] && top3[0].userId === myId}
              />
              <PodiumCard
                entry={top3[2]}
                place={3}
                color="#cd7f32"
                height={62}
                tint={tint}
                colors={colors}
                isMe={!!top3[2] && top3[2].userId === myId}
              />
            </View>
            <Text style={[styles.totalText, { color: colors.textDim }]}>
              {total} ranked fans
              {myRank > 0 ? ` · you're #${myRank}` : ''}
            </Text>
            </NeonSurface>
          </FadeInView>

          {/* Rest of the list */}
          <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {rest.length === 0 && entries.length <= 3 && (
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                The board is still warming up. Earn points by watching, reviewing and joining events.
              </Text>
            )}
            {rest.map((entry, i) => {
              const isMe = entry.userId === myId;
              return (
                <FadeInView key={entry.userId} delay={Math.min(i * 35, 500)} offset={8}>
                  <NeonSurface
                    tint={tint}
                    active={isMe}
                    style={[
                      styles.row,
                      { borderTopColor: colors.border },
                      isMe && { backgroundColor: `${tint}12` },
                    ]}
                  >
                    <InkMarks tint={tint} foil={isMe} />
                    <View style={styles.rankWrap}>
                      <Text style={[styles.rank, { color: isMe ? tint : colors.textMuted }]}>{i + 4}</Text>
                    </View>
                    {entry.avatar ? (
                      <Image source={{ uri: entry.avatar }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: `${tint}22` }]}>
                        <Text style={{ color: tint, fontWeight: '800' }}>
                          {entry.username?.[0]?.toUpperCase() || '?'}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                        {entry.username}
                        {isMe ? '  (you)' : ''}
                      </Text>
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        Level {entry.level} · {entry.achievements} achievements
                      </Text>
                    </View>
                    <Text style={[styles.points, { color: isMe ? tint : colors.text }]}>
                      {entry.points.toLocaleString()}
                    </Text>
                  </NeonSurface>
                </FadeInView>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  inkSpine: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  inkSlash: { position: 'absolute', top: 9, right: 12, height: 2, borderRadius: 1 },
  heroSlash: { top: 14, right: 22, height: 3 },
  foilSlash: { position: 'absolute', top: 20, right: 6, width: 46, height: 1, opacity: 0.8 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  podium: {
    margin: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  podiumKicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  podiumRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  podiumSlot: {
    flex: 1,
    alignItems: 'center',
  },
  podiumAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    marginBottom: 6,
  },
  podiumName: {
    fontSize: 12,
    fontWeight: '800',
    maxWidth: 92,
    textAlign: 'center',
  },
  podiumPoints: {
    fontSize: 12,
    fontWeight: '900',
    marginTop: 1,
  },
  podiumBlock: {
    width: '82%',
    borderWidth: 1,
    borderTopLeftRadius: borderRadius.sm,
    borderTopRightRadius: borderRadius.sm,
    marginTop: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  podiumPlace: {
    fontSize: 16,
    fontWeight: '900',
  },
  youTag: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 3,
  },
  totalText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  list: {
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
  },
  emptyText: {
    fontSize: fontSize.sm,
    padding: spacing.md,
    lineHeight: 20,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rankWrap: {
    width: 28,
    transform: [{ skewX: '-8deg' }],
  },
  rank: {
    width: 28,
    fontSize: fontSize.sm,
    fontWeight: '900',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  meta: {
    fontSize: 12,
    marginTop: 1,
  },
  points: {
    fontSize: fontSize.sm,
    fontWeight: '900',
  },
});
