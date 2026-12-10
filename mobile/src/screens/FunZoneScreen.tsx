import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Image,
  ImageBackground,
  RefreshControl,
  TouchableOpacity,
  Animated,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarMetrics } from '../hooks/useTabBarHeight';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useSocialAuth } from '../hooks/useSocialAuth';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import { api } from '../services/api';
import {
  AnimeOfTheDay,
  LeaderboardEntry,
  NewsItem,
  PollItem,
  WallpaperItem,
} from '../types';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import AdBanner from '../components/AdBanner';
import { spacing, fontSize, borderRadius } from '../theme';
import { alpha, neon, panel } from '../theme/cinematic';
import { timeAgo } from '../utils/helpers';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const FEATURE_CARD_WIDTH = (SCREEN_WIDTH - spacing.md * 2 - spacing.sm) / 2;
/** Three readable columns instead of four cramped ones. */
const WEB_CARD_WIDTH = (SCREEN_WIDTH - spacing.md * 2 - spacing.sm * 2) / 3;

const FUNZONE_CACHE_KEY = 'funzone:bundle:v1';
const FUNZONE_CACHE_TTL = 3 * 60_000;

type FunZoneBundle = {
  aotd: AnimeOfTheDay | null;
  leaders: LeaderboardEntry[];
  news: NewsItem[];
  poll: PollItem | null;
  walls: WallpaperItem[];
};

type Feature = {
  key: string;
  label: string;
  sub: string;
  emoji: string;
  route: string;
  params?: Record<string, any>;
  tint: string;
};

const FEATURES: Feature[] = [
  { key: 'quiz', label: 'Daily Quiz', sub: '5 questions', emoji: '🧠', route: 'Quiz', tint: '#22d3ee' },
  { key: 'plot', label: 'Guess the Plot', sub: '6 tries', emoji: '📖', route: 'Games', params: { mode: 'plot' }, tint: '#a855f7' },
  { key: 'ost', label: 'Guess the OST', sub: 'Music round', emoji: '🎵', route: 'Games', params: { mode: 'ost' }, tint: '#f59e0b' },
  { key: 'polls', label: 'Community Polls', sub: 'Cast a vote', emoji: '📊', route: 'Polls', tint: '#22c55e' },
  { key: 'leaderboard', label: 'Leaderboard', sub: 'Top fans', emoji: '🏆', route: 'Leaderboard', tint: '#eab308' },
  { key: 'rooms', label: 'Rooms', sub: 'Watch + voice', emoji: '🎬', route: 'Rooms', tint: '#38bdf8' },
  { key: 'wallpapers', label: 'Wallpapers', sub: 'Anime art', emoji: '🖼️', route: 'Wallpapers', tint: '#60a5fa' },
  { key: 'spin', label: 'Lucky Spin', sub: 'Daily reward', emoji: '🎁', route: 'Spin', tint: '#f59e0b' },
];

/** Small contextual shortcuts to related features that are easy to miss. */
type ExploreItem = {
  key: string;
  icon: string;
  label: string;
  sub: string;
  tint: string;
  route: string;
  params?: Record<string, any>;
  tab?: boolean;
};

const EXPLORE_ITEMS: ExploreItem[] = [
  { key: 'arena', icon: '⚔️', label: 'Anime Battles', sub: 'Vote in character tournaments', tint: '#f472b6', route: 'Tournaments', tab: true },
  { key: 'wordle', icon: '🟩', label: 'Anime Wordle', sub: 'Six tries to guess the title', tint: '#22c55e', route: 'Wordle' },
  { key: 'forum', icon: '💬', label: 'Community Forum', sub: 'Talk anime with other fans', tint: '#38bdf8', route: 'Forum', tab: true },
];

/** A small, curated set of extras — not the entire catalog. */
type MoreItem = {
  key: string;
  label: string;
  emoji: string;
  tint: string;
  route: string;
  params?: Record<string, any>;
  auth?: boolean;
};

const MORE_ITEMS: MoreItem[] = [
  { key: 'wordle', label: 'Anime Wordle', emoji: '🟩', tint: '#22c55e', route: 'Wordle' },
  { key: 'tierlist', label: 'Tier Lists', emoji: '🏆', tint: '#eab308', route: 'Hub', params: { kind: 'tierlist', title: 'Tier Lists' } },
  { key: 'bingo', label: 'Anime Bingo', emoji: '🎯', tint: '#f472b6', route: 'Hub', params: { kind: 'bingo', title: 'Anime Bingo' } },
  { key: 'manga', label: 'Manga', emoji: '📚', tint: '#f87171', route: 'Manga' },
  { key: 'watchparty', label: 'Watch Party', emoji: '👥', tint: '#38bdf8', route: 'WatchParty', auth: true },
  { key: 'dna', label: 'Anime DNA', emoji: '🧬', tint: '#a78bfa', route: 'TasteProfile' },
];

function LivePulse({ color }: { color: string }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);

  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] });

  return <Animated.View style={[styles.liveDot, { backgroundColor: color, opacity, transform: [{ scale }] }]} />;
}

/** Branded placeholder that keeps a section looking deliberate while data loads. */
function QuietPanel({
  icon,
  title,
  sub,
  tint,
  onPress,
}: {
  icon: string;
  title: string;
  sub: string;
  tint: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale style={styles.quietWrap} onPress={onPress}>
      <NeonSurface tint={tint} style={styles.quietPanel}>
        <Text style={styles.quietIcon}>{icon}</Text>
        <View style={styles.quietCopy}>
          <Text style={[styles.quietTitle, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.quietSub, { color: colors.textMuted }]} numberOfLines={2}>
            {sub}
          </Text>
        </View>
        <Text style={[styles.quietArrow, { color: tint }]}>›</Text>
      </NeonSurface>
    </PressableScale>
  );
}

export default function FunZoneScreen() {
  const insets = useSafeAreaInsets();
  const { tabBarHeight } = useTabBarMetrics();
  const navigation = useNavigation<any>();
  const { colors, isLaunch, isChristmas } = useTheme();
  const tint = isLaunch ? '#22d3ee' : isChristmas ? '#7dd3fc' : colors.primary;

  const cached = useRef(getScreenCache<FunZoneBundle>(FUNZONE_CACHE_KEY, FUNZONE_CACHE_TTL)).current;
  const [aotd, setAotd] = useState<AnimeOfTheDay | null>(cached?.aotd ?? null);
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>(cached?.leaders ?? []);
  const [news, setNews] = useState<NewsItem[]>(cached?.news ?? []);
  const [poll, setPoll] = useState<PollItem | null>(cached?.poll ?? null);
  const [walls, setWalls] = useState<WallpaperItem[]>(cached?.walls ?? []);
  const [refreshing, setRefreshing] = useState(false);
  const { signedIn } = useSocialAuth();

  const fetchBundle = useCallback(async (): Promise<FunZoneBundle> => {
    const [a, l, n, p, w] = await Promise.allSettled([
      api.fun.animeOfTheDay(),
      api.fun.leaderboard(5, 0),
      api.fun.news('all', 'week'),
      api.fun.polls(1, 1, true),
      api.fun.wallpapers({ sort: 'popular', perPage: 8 }),
    ]);

    return {
      aotd: a.status === 'fulfilled' ? a.value : null,
      leaders: l.status === 'fulfilled' ? l.value.entries || [] : [],
      news: n.status === 'fulfilled' ? (n.value || []).slice(0, 3) : [],
      poll: p.status === 'fulfilled' ? p.value.polls?.[0] || null : null,
      walls: w.status === 'fulfilled' ? w.value.items || [] : [],
    };
  }, []);

  const loadBundle = useCachedLoader<FunZoneBundle>(FUNZONE_CACHE_KEY, fetchBundle, FUNZONE_CACHE_TTL);

  const applyBundle = useCallback((data: FunZoneBundle) => {
    setAotd(data.aotd);
    setLeaders(data.leaders);
    setNews(data.news);
    setPoll(data.poll);
    setWalls(data.walls);
  }, []);

  const load = useCallback(
    async (force = false) => {
      try {
        const { data } = await loadBundle(force);
        applyBundle(data);
      } finally {
        setRefreshing(false);
      }
    },
    [applyBundle, loadBundle]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    void load(true);
  };

  const hero = aotd?.anime;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={tint} tintAlt="#f472b6" intensity={0.85} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarHeight + 16 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} />
        }
      >
        {/* Header */}
        <FadeInView delay={20} from="left">
          <NeonSurface tint={tint} active style={[styles.header, { paddingTop: insets.top + spacing.md }]}>
            <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(tint, 0.95) }]} />
            <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(tint, 0.8) }]} />
            <View style={styles.headerTop}>
              <View style={styles.headerCopy}>
                <Text style={[styles.kicker, { color: tint }]}>ZYNIVERSE PLAYGROUND</Text>
                <Text style={[styles.title, { color: colors.text }]}>Fun Zone</Text>
              </View>
              <View style={[styles.livePill, { borderColor: tint, backgroundColor: `${tint}18` }]}>
                <LivePulse color={tint} />
                <Text style={[styles.liveText, { color: tint }]}>LIVE</Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Daily picks, games, polls and anime art — all in one place.
            </Text>
          </NeonSurface>
        </FadeInView>

        {/* Explore this feature */}
        <FadeInView delay={90} from="left">
          <View style={styles.exploreSection}>
            <Text style={[styles.exploreTitle, { color: tint }]}>EXPLORE THIS FEATURE</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.exploreRow}
            >
              {EXPLORE_ITEMS.map((item) => (
                <PressableScale
                  key={item.key}
                  accessibilityLabel={`Explore ${item.label}`}
                  onPress={() =>
                    item.tab
                      ? navigation.navigate('MainTabs', { screen: item.route })
                      : navigation.navigate(item.route, item.params)
                  }
                  style={styles.exploreCard}
                >
                  <NeonSurface tint={item.tint} style={styles.explorePanel}>
                    <View style={[styles.exploreIcon, { backgroundColor: alpha(item.tint, 0.14) }]}>
                      <Text style={styles.exploreEmoji}>{item.icon}</Text>
                    </View>
                    <View style={styles.exploreCopy}>
                      <Text style={[styles.exploreLabel, { color: colors.text }]} numberOfLines={2}>
                        {item.label}
                      </Text>
                      <Text style={[styles.exploreSub, { color: colors.textMuted }]} numberOfLines={2}>
                        {item.sub}
                      </Text>
                    </View>
                    <Text style={[styles.exploreArrow, { color: tint }]}>›</Text>
                  </NeonSurface>
                </PressableScale>
              ))}
            </ScrollView>
          </View>
        </FadeInView>

        {/* Anime of the day */}
        {hero && (
          <FadeInView delay={40} from="left">
            <PressableScale
              style={styles.heroWrap}
              onPress={() =>
                navigation.navigate('AnimeDetail', { id: hero.id, title: hero.title })
              }
            >
              <ImageBackground
                source={{ uri: hero.image }}
                style={styles.hero}
                imageStyle={{ borderRadius: borderRadius.lg }}
              >
                <View style={styles.heroShade} />
                <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(tint, 0.95) }]} />
                <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(tint, 0.8) }]} />
                <View style={styles.heroInner}>
                  <View style={[styles.pickBadge, { backgroundColor: tint }]}>
                    <Text style={styles.pickBadgeText}>🌅 TODAY&apos;S PICK</Text>
                  </View>
                  <Text style={styles.heroTitle} numberOfLines={2}>
                    {hero.title}
                  </Text>
                  <Text style={styles.heroMeta} numberOfLines={1}>
                    {[
                      hero.format,
                      hero.episodes ? `${hero.episodes} eps` : null,
                      hero.score ? `${(hero.score / 10).toFixed(1)} ★` : null,
                      hero.status,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  <View style={styles.genreRow}>
                    {(hero.genres || []).slice(0, 3).map((g) => (
                      <View key={g} style={styles.genreChip}>
                        <Text style={styles.genreText}>{g}</Text>
                      </View>
                    ))}
                  </View>
                  {!!aotd?.why && (
                    <Text style={styles.whyText} numberOfLines={2}>
                      {aotd.why}
                    </Text>
                  )}
                </View>
              </ImageBackground>
            </PressableScale>
          </FadeInView>
        )}

        {/* Feature grid */}
        <FadeInView delay={120} from="left">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Play &amp; Discover</Text>
          <View style={styles.grid}>
            {FEATURES.map((f, i) => (
              <FadeInView key={f.key} delay={140 + i * 45} offset={10} from="left">
                <PressableScale
                  style={[styles.featureCardWrap, { width: FEATURE_CARD_WIDTH }]}
                  onPress={() => navigation.navigate(f.route, f.params)}
                >
                  <NeonSurface tint={f.tint} style={styles.featureCard}>
                    <View style={[styles.featureGlow, { backgroundColor: alpha(f.tint, 0.14) }]}>
                      <Text style={styles.featureEmoji}>{f.emoji}</Text>
                    </View>
                    <Text style={[styles.featureLabel, { color: colors.text }]} numberOfLines={2}>
                      {f.label}
                    </Text>
                    <Text style={[styles.featureSub, { color: f.tint }]} numberOfLines={1}>
                      {f.sub}
                    </Text>
                  </NeonSurface>
                </PressableScale>
              </FadeInView>
            ))}
          </View>
        </FadeInView>

        {/* Poll preview — always present, never an empty hole */}
        <FadeInView delay={200} from="left">
          {poll ? (
            <PressableScale
              style={styles.pollCardWrap}
              onPress={() => navigation.navigate('Polls')}
            >
              <NeonSurface tint={neon.green} style={styles.pollCard}>
                <View style={styles.pollHead}>
                  <Text style={[styles.pollKicker, { color: '#22c55e' }]}>🗳️ LIVE POLL</Text>
                  <Text style={[styles.pollCount, { color: colors.textMuted }]}>
                    {poll._count?.votes || 0} votes
                  </Text>
                </View>
                <Text style={[styles.pollTitle, { color: colors.text }]} numberOfLines={3}>
                  {poll.title}
                </Text>
                {poll.options.slice(0, 2).map((o) => (
                  <View key={o.id} style={[styles.pollOption, { borderColor: colors.border }]}>
                    <Text style={[styles.pollOptionText, { color: colors.textMuted }]} numberOfLines={2}>
                      {o.label}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.tapHint, { color: '#22c55e' }]}>Tap to vote →</Text>
              </NeonSurface>
            </PressableScale>
          ) : (
            <View style={styles.pollCardWrap}>
              <QuietPanel
                icon="🗳️"
                title="The next poll is warming up"
                sub="Open Polls to see the latest community vote — or come back in a bit."
                tint={neon.green}
                onPress={() => navigation.navigate('Polls')}
              />
            </View>
          )}
        </FadeInView>

        {/* Leaderboard preview */}
        <FadeInView delay={240} from="left">
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Top Fans</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Leaderboard')}>
              <Text style={[styles.seeAll, { color: tint }]}>See all →</Text>
            </TouchableOpacity>
          </View>
          {leaders.length > 0 ? (
            <NeonSurface tint={tint} style={styles.board}>
              {leaders.slice(0, 3).map((entry, i) => (
                <View
                  key={entry.userId}
                  style={[
                    styles.boardRow,
                    i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth },
                  ]}
                >
                  <Text style={styles.medal}>{['🥇', '🥈', '🥉'][i] || `#${i + 1}`}</Text>
                  {entry.avatar ? (
                    <Image source={{ uri: entry.avatar }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: `${tint}33` }]}>
                      <Text style={{ color: tint, fontWeight: '800' }}>
                        {entry.username?.[0]?.toUpperCase() || '?'}
                      </Text>
                    </View>
                  )}
                  <View style={styles.boardCopy}>
                    <Text style={[styles.boardName, { color: colors.text }]} numberOfLines={1}>
                      {entry.username}
                    </Text>
                    <Text style={[styles.boardMeta, { color: colors.textMuted }]} numberOfLines={1}>
                      Lv {entry.level} · {entry.achievements} badges
                    </Text>
                  </View>
                  <Text style={[styles.points, { color: tint }]}>{entry.points.toLocaleString()}</Text>
                </View>
              ))}
            </NeonSurface>
          ) : (
            <QuietPanel
              icon="🏆"
              title="First spot is still open"
              sub="Play quizzes and games to climb the fan leaderboard."
              tint={tint}
              onPress={() => navigation.navigate('Leaderboard')}
            />
          )}
        </FadeInView>

        {/* Wallpaper strip */}
        <FadeInView delay={280} from="left">
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Wallpaper Drop</Text>
            <TouchableOpacity onPress={() => navigation.navigate('Wallpapers')}>
              <Text style={[styles.seeAll, { color: tint }]}>Browse →</Text>
            </TouchableOpacity>
          </View>
          {walls.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: spacing.md }}
            >
              {walls.slice(0, 6).map((w) => (
                <PressableScale
                  key={w.id}
                  onPress={() => navigation.navigate('Wallpapers')}
                  style={styles.wallCard}
                >
                  <Image
                    source={{ uri: w.thumbnailUrl || w.imageUrl }}
                    style={styles.wallImage}
                    resizeMode="cover"
                  />
                  <View style={styles.wallShade} />
                  <Text style={styles.wallTitle} numberOfLines={1}>
                    {w.animeTitle || w.title}
                  </Text>
                </PressableScale>
              ))}
            </ScrollView>
          ) : (
            <QuietPanel
              icon="🖼️"
              title="Fresh walls are on the way"
              sub="Browse the current anime art collection while the next drop lands."
              tint="#38bdf8"
              onPress={() => navigation.navigate('Wallpapers')}
            />
          )}
        </FadeInView>

        {/* News preview */}
        <FadeInView delay={320} from="left">
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Fresh News</Text>
            <TouchableOpacity onPress={() => navigation.navigate('News')}>
              <Text style={[styles.seeAll, { color: tint }]}>More →</Text>
            </TouchableOpacity>
          </View>
          {news.length > 0 ? (
            news.map((n, i) => (
              <PressableScale
                key={n.id || i}
                onPress={() => navigation.navigate('News')}
                style={[styles.newsRow, { borderBottomColor: colors.border }]}
              >
                {n.image ? (
                  <Image source={{ uri: n.image }} style={styles.newsThumb} />
                ) : (
                  <View style={[styles.newsThumb, { backgroundColor: `${tint}22` }]}>
                    <Text style={{ fontSize: 20 }}>📰</Text>
                  </View>
                )}
                <View style={styles.newsCopy}>
                  <Text style={[styles.newsTitle, { color: colors.text }]} numberOfLines={2}>
                    {n.title}
                  </Text>
                  <Text style={[styles.newsMeta, { color: colors.textMuted }]} numberOfLines={1}>
                    {timeAgo(n.publishedAt)}
                  </Text>
                </View>
              </PressableScale>
            ))
          ) : (
            <QuietPanel
              icon="📰"
              title="News desk is quiet today"
              sub="Open the news feed for the latest anime headlines and updates."
              tint={tint}
              onPress={() => navigation.navigate('News')}
            />
          )}
        </FadeInView>

        {/* Schedule & clips */}
        <FadeInView delay={340} from="left">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Watch & Listen</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.streamRow}
          >
            {[
              {
                key: 'tv',
                title: 'TV Schedule',
                sub: 'Channels · airings · schedule',
                emoji: '📺',
                tint: '#ef4444',
                onPress: () => navigation.navigate('TVGuide'),
                live: false,
              },
              {
                key: 'reels',
                title: 'Reels',
                sub: 'Clips & edits',
                emoji: '🎬',
                tint: '#f472b6',
                onPress: () => navigation.navigate('Reels'),
                live: false,
              },
              {
                key: 'dub-hub',
                title: 'Dub Hub',
                sub: 'Series · Movies · Schedule',
                emoji: '🇮🇳',
                tint: '#ff9933',
                onPress: () => navigation.navigate('HindiDub', { tab: 'all' }),
                live: true,
              },
            ].map((card) => (
              <PressableScale
                key={card.key}
                onPress={card.onPress}
                style={styles.streamCardWrap}
              >
                <NeonSurface tint={card.tint} style={styles.streamCard}>
                  <View style={[styles.streamGlow, { backgroundColor: alpha(card.tint, 0.14) }]}>
                    <Text style={styles.streamEmoji}>{card.emoji}</Text>
                  </View>
                  {card.live && (
                    <View style={styles.streamLiveRow}>
                      <LivePulse color={card.tint} />
                      <Text style={[styles.streamLiveText, { color: card.tint }]}>LIVE</Text>
                    </View>
                  )}
                  <Text style={[styles.streamTitle, { color: colors.text }]} numberOfLines={1}>
                    {card.title}
                  </Text>
                  <Text style={[styles.streamSub, { color: card.tint }]} numberOfLines={2}>
                    {card.sub}
                  </Text>
                </NeonSurface>
              </PressableScale>
            ))}
          </ScrollView>
        </FadeInView>

        {/* Curated extras — the full catalog lives in All Features. */}
        <FadeInView delay={380} from="left">
          <View style={styles.sectionHeadRow}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>More ways to play</Text>
            <Text style={[styles.sectionHint, { color: colors.textMuted }]}>Hand-picked extras</Text>
          </View>

          <View style={styles.webGrid}>
            {MORE_ITEMS.map((item, i) => {
              const locked = !!item.auth && !signedIn;
              return (
                <FadeInView key={item.key} delay={400 + i * 40} offset={8} from="left">
                  <PressableScale
                    style={[styles.webCardWrap, { width: WEB_CARD_WIDTH }]}
                    onPress={() => {
                      if (locked) {
                        navigation.navigate('Login');
                        return;
                      }
                      navigation.navigate(item.route, item.params);
                    }}
                  >
                    <NeonSurface tint={item.tint} style={styles.webCard}>
                      {locked ? (
                        <View style={[styles.webLock, { backgroundColor: `${tint}26` }]}>
                          <Text style={styles.webLockText}>🔒</Text>
                        </View>
                      ) : null}
                      <Text style={styles.webEmoji}>{item.emoji}</Text>
                      <Text style={[styles.webLabel, { color: colors.text }]} numberOfLines={2}>
                        {item.label}
                      </Text>
                      <View style={[styles.webDot, { backgroundColor: item.tint }]} />
                    </NeonSurface>
                  </PressableScale>
                </FadeInView>
              );
            })}
          </View>

          <PressableScale
            style={[styles.openSiteBtn, { borderColor: tint, backgroundColor: `${tint}14` }]}
            onPress={() => navigation.navigate('AllFeatures')}
          >
            <Text style={[styles.openSiteText, { color: tint }]}>Browse all features →</Text>
            <Text style={[styles.openSiteSub, { color: colors.textMuted }]}>
              Every screen, tool and guide in one searchable place
            </Text>
          </PressableScale>
        </FadeInView>

        <AdBanner placement="home-bottom" />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Every panel now wraps its own content instead of sitting behind it.
  heroInkSpine: {
    position: 'absolute',
    top: panel.notch,
    bottom: panel.notch,
    left: 0,
    width: panel.spine,
    borderRadius: panel.spine,
  },
  heroInkCut: {
    position: 'absolute',
    top: 14,
    right: 5,
    width: 22,
    height: 1.5,
    borderRadius: 1,
    transform: [{ rotate: `${panel.slash}deg` }],
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  kicker: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 3,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    lineHeight: 19,
  },
  exploreSection: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  exploreTitle: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  exploreRow: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  exploreCard: {
    width: 232,
  },
  explorePanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: spacing.sm + 2,
    minHeight: 78,
  },
  exploreIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreEmoji: { fontSize: 19 },
  exploreCopy: { flex: 1, minWidth: 0 },
  exploreLabel: { fontSize: 14, fontWeight: '800', lineHeight: 18 },
  exploreSub: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  exploreArrow: { fontSize: 20, fontWeight: '700' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  liveText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  heroWrap: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.lg,
  },
  hero: {
    height: 250,
    justifyContent: 'flex-end',
  },
  heroShade: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: borderRadius.lg,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  heroInner: {
    padding: spacing.md,
  },
  pickBadge: {
    alignSelf: 'flex-start',
    borderRadius: borderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: spacing.sm,
  },
  pickBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  heroTitle: {
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  heroMeta: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    marginTop: 4,
  },
  genreRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: spacing.sm,
  },
  genreChip: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginRight: 6,
    marginBottom: 4,
  },
  genreText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  whyText: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
    fontStyle: 'italic',
  },
  sectionTitle: {
    fontSize: fontSize.lg,
    fontWeight: '800',
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginRight: spacing.md,
  },
  seeAll: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHint: {
    fontSize: 12,
    fontWeight: '600',
    marginRight: spacing.md,
    marginTop: spacing.lg,
  },
  quietWrap: {
    marginHorizontal: spacing.md,
  },
  quietPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    minHeight: 78,
  },
  quietIcon: {
    fontSize: 24,
  },
  quietCopy: {
    flex: 1,
    minWidth: 0,
  },
  quietTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  quietSub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  quietArrow: {
    fontSize: 20,
    fontWeight: '800',
  },
  featureSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  featureSearchIcon: {
    fontSize: 15,
  },
  featureSearchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  featureClear: {
    fontSize: 14,
    fontWeight: '800',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  featureCardWrap: {
    marginBottom: spacing.xs,
  },
  streamRow: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  streamCardWrap: {},
  streamCard: {
    width: 182,
    padding: spacing.md,
    minHeight: 144,
  },
  streamGlow: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  streamEmoji: { fontSize: 20 },
  streamLiveRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  streamLiveText: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  streamTitle: { fontSize: fontSize.sm, fontWeight: '800', lineHeight: 19 },
  streamSub: { fontSize: 12, fontWeight: '700', marginTop: 4, lineHeight: 16 },
  webGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  webGroupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    gap: spacing.sm,
  },
  webGroupTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  webGroupToggle: {
    fontSize: 12,
    fontWeight: '800',
  },
  openSiteBtn: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  openSiteText: { fontSize: fontSize.sm, fontWeight: '800' },
  openSiteSub: { fontSize: 12, textAlign: 'center', lineHeight: 17 },
  webCardWrap: {},
  webCard: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    minHeight: 110,
    justifyContent: 'center',
  },
  webLock: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webLockText: {
    fontSize: 12,
  },
  webEmoji: { fontSize: 22, marginBottom: 6 },
  webLabel: { fontSize: 12, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
  webDot: { width: 14, height: 2, borderRadius: 1, marginTop: 8 },
  featureCard: {
    padding: spacing.md,
    minHeight: 126,
  },
  featureGlow: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  featureEmoji: {
    fontSize: 22,
  },
  featureLabel: {
    fontSize: fontSize.sm,
    fontWeight: '800',
    lineHeight: 19,
  },
  featureSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    lineHeight: 14,
  },
  pollCardWrap: {
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
  },
  pollCard: {
    padding: spacing.md,
  },
  pollHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  pollKicker: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1,
  },
  pollCount: {
    fontSize: 12,
  },
  pollTitle: {
    fontSize: fontSize.md,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  pollOption: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },
  pollOptionText: {
    fontSize: fontSize.xs,
  },
  tapHint: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  board: {
    marginHorizontal: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: spacing.sm,
  },
  boardCopy: {
    flex: 1,
    minWidth: 0,
  },
  medal: {
    width: 26,
    fontSize: 16,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginRight: 10,
  },
  avatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardName: {
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  boardMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  points: {
    fontSize: fontSize.sm,
    fontWeight: '900',
  },
  wallCard: {
    width: 120,
    height: 170,
    borderRadius: borderRadius.md,
    marginRight: spacing.sm,
    overflow: 'hidden',
  },
  wallImage: {
    width: '100%',
    height: '100%',
  },
  wallShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  wallTitle: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  newsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  newsThumb: {
    width: 58,
    height: 58,
    borderRadius: borderRadius.md,
    marginRight: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newsCopy: {
    flex: 1,
    minWidth: 0,
  },
  newsTitle: {
    fontSize: fontSize.sm,
    fontWeight: '700',
    lineHeight: 18,
  },
  newsMeta: {
    fontSize: 12,
    marginTop: 3,
  },
});
