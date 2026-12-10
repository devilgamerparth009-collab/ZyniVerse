import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api, getCurrentUser } from '../services/api';
import { getScreenCache, setScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { PollItem } from '../types';
import ScreenHeader from '../components/ScreenHeader';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import ErrorView from '../components/ErrorView';
import { spacing, fontSize, borderRadius } from '../theme';
import { alpha, auraTint, ink, neon, panel } from '../theme/cinematic';
import { timeAgo } from '../utils/helpers';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';

const POLL_CACHE_TTL = 3 * 60_000;
type PollBundle = { polls: PollItem[]; loggedIn: boolean };

function InkMarks({ tint, hero = false }: { tint: string; hero?: boolean }) {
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
    </View>
  );
}

function Bar({ pct, color, track }: { pct: number; color: string; track: string }) {
  const width = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      width.setValue(pct);
      return;
    }
    Animated.timing(width, {
      toValue: pct,
      duration: 650,
      useNativeDriver: false,
    }).start();
  }, [pct, reducedMotion, width]);

  return (
    <View style={[styles.barTrack, { backgroundColor: track }]}>
      <Animated.View
        style={[
          styles.barFill,
          {
            backgroundColor: color,
            width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </View>
  );
}

export default function PollsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors, isLaunch } = useTheme();
  const tint = isLaunch ? '#22d3ee' : colors.primary;

  const { signedIn } = useSocialAuth();
  const cacheKey = `polls:${signedIn ? 'in' : 'out'}:v1`;
  const cached = useRef(getScreenCache<PollBundle>(cacheKey, POLL_CACHE_TTL)).current;
  const [polls, setPolls] = useState<PollItem[]>(cached?.polls ?? []);
  const [myVotes, setMyVotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voting, setVoting] = useState<string | null>(null);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(cached?.loggedIn ?? null);

  const fetchPolls = useCallback(async (): Promise<PollBundle> => {
    const [data, user] = await Promise.all([
      api.fun.polls(1, 30, false),
      getCurrentUser().catch(() => null),
    ]);
    return { polls: data.polls || [], loggedIn: !!user };
  }, []);

  const loadCached = useCachedLoader<PollBundle>(cacheKey, fetchPolls, POLL_CACHE_TTL);

  const load = useCallback(
    async (force = false) => {
      setError(null);
      try {
        const { data } = await loadCached(force);
        setPolls(data.polls);
        setLoggedIn(data.loggedIn);
      } catch {
        setError('Could not load polls right now.');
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

  const vote = async (poll: PollItem, optionId: string) => {
    if (myVotes[poll.id]) return;
    if (loggedIn === false) {
      Alert.alert('Sign in to vote', 'Create a free account to vote in community polls.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Sign in', onPress: () => navigation.navigate('Login') },
      ]);
      return;
    }
    setVoting(poll.id);
    try {
      const updated = await api.fun.votePoll(poll.id, optionId);
      setMyVotes((m) => ({ ...m, [poll.id]: optionId }));
      const nextPolls = polls.map((p) =>
        p.id === poll.id
          ? {
              ...p,
              ...updated,
              options: updated?.options?.length ? updated.options : p.options,
            }
          : p
      );
      setPolls(nextPolls);
      setScreenCache(cacheKey, { polls: nextPolls, loggedIn: !!loggedIn });
    } catch (e: any) {
      Alert.alert('Vote failed', e?.message || 'Please try again in a moment.');
    } finally {
      setVoting(null);
    }
  };

  const totalVotes = (poll: PollItem) =>
    poll.options.reduce((sum, o) => sum + (o._count?.votes || 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={tint} tintAlt={auraTint(1)} intensity={0.85} />
      <ScreenHeader
        title="Community Polls"
        emoji="🗳️"
        subtitle="Vote and see what the fandom thinks"
        accent={tint}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={tint} size="large" />
        </View>
      ) : error ? (
        <ErrorView message={error} onRetry={load} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} />
          }
        >
          <FadeInView delay={20} duration={460} from="right">
            <NeonSurface tint={neon.violet} active style={styles.hero}>
              <InkMarks tint={neon.violet} hero />
              <Text style={[styles.heroEyebrow, { color: neon.violet }]}>COMMUNITY PULSE</Text>
              <Text style={[styles.heroTitle, { color: colors.text }]}>Have your say</Text>
              <Text style={[styles.heroCopy, { color: colors.textMuted }]}>
                Vote on live polls and watch the fandom's answers take shape.
              </Text>
            </NeonSurface>
          </FadeInView>

          {polls.length === 0 && (
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🗳️</Text>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No live polls yet</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Check back soon — the community posts new polls every week.
              </Text>
            </View>
          )}

          {polls.map((poll, pi) => {
            const votedOption = myVotes[poll.id];
            const total = totalVotes(poll);
            return (
              <FadeInView
                key={poll.id}
                delay={pi * 70}
                from={pi % 2 ? 'right' : 'left'}
              >
                <NeonSurface
                  tint={tint}
                  active={!!votedOption}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <InkMarks tint={tint} />
                  <View style={styles.cardHead}>
                    <View style={[styles.liveTag, { backgroundColor: `${tint}1f` }]}>
                      <Text style={[styles.liveTagText, { color: tint }]}>● POLL</Text>
                    </View>
                    <Text style={[styles.meta, { color: colors.textDim }]}>
                      {poll.createdBy?.username ? `by ${poll.createdBy.username} · ` : ''}
                      {timeAgo(poll.createdAt)}
                    </Text>
                  </View>

                  <Text style={[styles.title, { color: colors.text }]}>{poll.title}</Text>
                  {!!poll.description && (
                    <Text style={[styles.desc, { color: colors.textMuted }]}>{poll.description}</Text>
                  )}

                  <View style={{ marginTop: spacing.sm }}>
                    {poll.options.map((opt) => {
                      const votes = opt._count?.votes || 0;
                      const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                      const showResults = !!votedOption;
                      const isMine = votedOption === opt.id;

                      if (!showResults) {
                        return (
                          <PressableScale
                            key={opt.id}
                            onPress={() => vote(poll, opt.id)}
                            style={[
                              styles.optionBtn,
                              { borderColor: colors.border, backgroundColor: colors.background },
                            ]}
                          >
                            <Text style={[styles.optionText, { color: colors.text }]}>{opt.label}</Text>
                            {voting === poll.id ? (
                              <ActivityIndicator size="small" color={tint} />
                            ) : (
                              <Text style={[styles.voteArrow, { color: tint }]}>Vote →</Text>
                            )}
                          </PressableScale>
                        );
                      }

                      return (
                        <NeonSurface
                          key={opt.id}
                          tint={tint}
                          active={isMine}
                          style={[
                            styles.resultRow,
                            { borderColor: isMine ? tint : colors.border },
                          ]}
                        >
                          <InkMarks tint={tint} />
                          <View style={styles.resultTop}>
                            <Text
                              style={[styles.resultLabel, { color: isMine ? tint : colors.text }]}
                              numberOfLines={2}
                            >
                              {isMine ? '✓ ' : ''}
                              {opt.label}
                            </Text>
                            <Text style={[styles.pct, { color: isMine ? tint : colors.textMuted }]}>
                              {pct}%
                            </Text>
                          </View>
                          <Bar pct={pct} color={isMine ? tint : colors.textDim} track={colors.border} />
                          <Text style={[styles.voteCount, { color: colors.textDim }]}>
                            {votes} vote{votes === 1 ? '' : 's'}
                          </Text>
                        </NeonSurface>
                      );
                    })}
                  </View>

                  <View style={styles.cardFoot}>
                    <Text style={[styles.totalVotes, { color: colors.textDim }]}>
                      {total} total vote{total === 1 ? '' : 's'}
                    </Text>
                    {!votedOption && loggedIn === false && (
                      <TouchableOpacity onPress={() => navigation.navigate('Login')}>
                        <Text style={[styles.signInHint, { color: tint }]}>Sign in to vote</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </NeonSurface>
              </FadeInView>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  inkSpine: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  inkSlash: { position: 'absolute', top: 9, right: 12, height: 2, borderRadius: 1 },
  heroSlash: { top: 14, right: 22, height: 3 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
  emptyEmoji: {
    fontSize: 54,
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: fontSize.sm,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
    paddingHorizontal: spacing.lg,
  },
  hero: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 6,
  },
  heroCopy: {
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginTop: 8,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  liveTag: {
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  liveTagText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  meta: {
    fontSize: 12,
  },
  title: {
    fontSize: fontSize.md,
    fontWeight: '800',
    lineHeight: 22,
  },
  desc: {
    fontSize: fontSize.xs,
    marginTop: 4,
    lineHeight: 18,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    marginBottom: 8,
  },
  optionText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: '600',
    marginRight: 8,
  },
  voteArrow: {
    fontSize: 12,
    fontWeight: '800',
  },
  resultRow: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: 10,
    marginBottom: 8,
  },
  resultTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  resultLabel: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: '700',
    marginRight: 8,
  },
  pct: {
    fontSize: fontSize.sm,
    fontWeight: '900',
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  voteCount: {
    fontSize: 12,
    marginTop: 4,
  },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  totalVotes: {
    fontSize: 12,
  },
  signInHint: {
    fontSize: 12,
    fontWeight: '800',
  },
});
