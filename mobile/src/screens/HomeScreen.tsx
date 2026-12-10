import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Animated,
  Easing,
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabBarMetrics } from '../hooks/useTabBarHeight';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { colors, themed, spacing, fontSize, borderRadius } from '../theme';
import { alpha, neon, panel, radius, space, lift } from '../theme/cinematic';
import { api, getCurrentUser } from '../services/api';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { checkForUpdate, getReadyUpdate, type UpdateRelease } from '../services/updater';
import { Anime, AnimeOfTheDay, User, WatchlistItem } from '../types';
import { animePoster, animeTitle, LIST_STATUS_LABEL, formatScore } from '../utils/helpers';
import ShowcaseRail from '../components/ShowcaseRail';
import ErrorView from '../components/ErrorView';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import AdBanner from '../components/AdBanner';
import SafeImage from '../components/SafeImage';
import Snowfall from '../components/Snowfall';
import ChristmasBanner from '../components/ChristmasBanner';
import LaunchGlow from '../components/LaunchGlow';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import PosterShade from '../components/cinematic/PosterShade';
import NeonSurface from '../components/cinematic/NeonSurface';
import GlassPanel from '../components/cinematic/GlassPanel';
import InkHalo from '../components/cinematic/InkHalo';
import SectionHeading from '../components/cinematic/SectionHeading';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useGuest } from '../hooks/useGuest';

type Shortcut = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  sub: string;
  route: string;
  tint: string;
  params?: Record<string, string>;
};

const HOME_CACHE_TTL = 3 * 60_000;

type HomeBundle = {
  trending: Anime[];
  popular: Anime[];
  seasonal: Anime[];
  topRated: Anime[];
  upcoming: Anime[];
  continueWatching: { entry: WatchlistItem; anime: Anime }[];
  aotd: AnimeOfTheDay | null;
  user: User | null;
  unread: number;
};

/** Social moments come first — the app should feel alive on open. */
const SOCIAL_ITEMS: Shortcut[] = [
  { icon: 'sparkles', title: 'Stories', sub: 'Daily moments', route: 'Stories', tint: neon.magenta },
  { icon: 'megaphone', title: 'Broadcast', sub: 'Creator updates', route: 'Channels', tint: neon.amber },
  { icon: 'newspaper', title: 'Feed', sub: 'Hot takes', route: 'Feed', tint: neon.violet },
];

/**
 * The three things a new user should understand first. These are plain-language
 * answers to "what is this app for?" and they sit above the long feeds.
 */
const START_ITEMS: Shortcut[] = [
  { icon: 'compass', title: 'Discover anime', sub: 'Trending, seasonal & top picks', route: 'Search', tint: neon.cyan },
  { icon: 'bookmark', title: 'Track your list', sub: 'Watchlist, ratings & progress', route: 'Tracker', tint: neon.violet },
  { icon: 'chatbubbles', title: 'Join the fandom', sub: 'Forum, clubs, polls & events', route: 'Forum', tint: neon.magenta },
];

const VALUE_ITEMS = [
  { icon: 'sparkles' as const, title: 'Find', sub: 'your next anime', tint: neon.cyan },
  { icon: 'checkmark-done' as const, title: 'Track', sub: 'every episode', tint: neon.violet },
  { icon: 'people' as const, title: 'Belong', sub: 'to the fandom', tint: neon.magenta },
];

/** Anitally-style organised discovery — one tap to the new native hubs. */
const SPOTLIGHT_ITEMS: Shortcut[] = [
  { icon: 'sparkles', title: 'Spotlight', sub: 'Airing, dubs, news', route: 'Spotlight', tint: neon.violet },
  { icon: 'chatbubbles', title: 'Social Hub', sub: 'Posts · Reels · Text', route: 'SocialSpotlight', tint: neon.magenta },
  { icon: 'film', title: 'Box Office', sub: 'India + worldwide', route: 'MovieBoxOffice', tint: neon.amber },
  { icon: 'calendar', title: 'Comic Con', sub: 'Real anime events', route: 'Conventions', tint: neon.blue },
];

type HomeCategory = 'forYou' | 'anime' | 'dub' | 'community' | 'tools';

/** Website-style categories: tap instead of scrolling one endless feed. */
const CATEGORY_ITEMS: {
  key: HomeCategory;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
}[] = [
  { key: 'forYou', label: 'For You', icon: 'sparkles', tint: neon.violet },
  { key: 'anime', label: 'Anime', icon: 'film', tint: neon.cyan },
  { key: 'dub', label: 'Dub', icon: 'mic', tint: neon.amber },
  { key: 'community', label: 'Fandom', icon: 'people', tint: neon.magenta },
  { key: 'tools', label: 'Tools', icon: 'apps', tint: neon.indigo },
];

const DUB_SHORTCUTS: Shortcut[] = [
  { icon: 'mic', title: 'Dub Hub', sub: 'Hindi · Tamil · Telugu', route: 'HindiDub', tint: neon.amber },
  { icon: 'calendar', title: 'Dub Schedule', sub: 'Announced drops', route: 'DailyDubSchedule', tint: neon.cyan },
  { icon: 'radio', title: 'Latest Dubs', sub: 'Recent updates', route: 'LiveDubs', tint: neon.magenta },
  { icon: 'tv', title: 'TV Schedule', sub: 'Verified airings', route: 'TVGuide', tint: neon.blue },
];

const COMMUNITY_SHORTCUTS: Shortcut[] = [
  { icon: 'chatbubbles', title: 'Forum', sub: 'Discussions & fandom', route: 'Forum', tint: neon.cyan },
  { icon: 'people', title: 'Clubs', sub: 'Fan communities', route: 'Clubs', tint: neon.indigo },
  { icon: 'videocam', title: 'Watch Party', sub: 'Watch together', route: 'WatchParty', tint: neon.green },
  { icon: 'newspaper', title: 'Feed', sub: 'Hot takes & posts', route: 'Feed', tint: neon.violet },
];

const TOOL_SHORTCUTS: Shortcut[] = [
  { icon: 'apps', title: 'All Features', sub: 'Every tool in one place', route: 'AllFeatures', tint: neon.indigo },
  { icon: 'calendar', title: 'Schedule', sub: 'Airing calendar', route: 'Schedule', tint: neon.amber },
  { icon: 'cloud-download', title: 'Import List', sub: 'AniList / MAL', route: 'ImportList', tint: neon.green },
  { icon: 'settings', title: 'Settings', sub: 'Theme & preferences', route: 'Settings', tint: neon.magenta },
];

/** Category shortcuts — a short grid of tiles instead of one endless feed. */
function ShortcutGrid({
  eyebrow,
  title,
  items,
  accent,
  onPress,
}: {
  eyebrow: string;
  title: string;
  items: Shortcut[];
  accent: string;
  onPress: (item: Shortcut) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow={eyebrow} title={title} tint={accent} />
      <View style={styles.shortcutGrid}>
        {items.map((item, index) => (
          <FadeInView
            key={item.title}
            delay={Math.min(index, 6) * 45}
            duration={380}
            offset={10}
            style={styles.shortcutTile}
          >
            <PressableScale
              onPress={() => onPress(item)}
              accessibilityLabel={`Open ${item.title}`}
            >
              <NeonSurface tint={item.tint} style={styles.shortcutSurface}>
                <View style={styles.shortcutTop}>
                  <View style={[styles.shortcutIcon, { backgroundColor: alpha(item.tint, 0.16) }]}>
                    <Ionicons name={item.icon} size={18} color={item.tint} />
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={alpha(item.tint, 0.8)} />
                </View>
                <Text style={[styles.shortcutTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.shortcutSub, { color: colors.textDim }]} numberOfLines={2}>
                  {item.sub}
                </Text>
              </NeonSurface>
            </PressableScale>
          </FadeInView>
        ))}
      </View>
    </View>
  );
}

/** Compact social rail used by For You and the Fandom lane. */
function SocialPulse() {
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  return (
    <View style={styles.pulseSection}>
      <View style={styles.pulseHead}>
        <Text style={[styles.pulseEyebrow, { color: neon.magenta }]}>FROM THE FANDOM</Text>
        <Text style={[styles.pulseCaption, { color: colors.textDim }]}>Tap a story to step in</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pulseRail}
      >
        {SOCIAL_ITEMS.map((item) => (
          <PressableScale
            key={item.title}
            onPress={() => navigation.navigate(item.route)}
            accessibilityLabel={`Open ${item.title}`}
            style={styles.pulseItem}
          >
            <View style={[styles.pulseRing, { borderColor: alpha(item.tint, 0.75) }]}>
              <View style={[styles.pulseCore, { backgroundColor: alpha(item.tint, 0.2) }]}>
                <Ionicons name={item.icon} size={20} color={item.tint} />
              </View>
            </View>
            <Text style={[styles.pulseTitle, { color: colors.text }]}>{item.title}</Text>
            <Text style={[styles.pulseSub, { color: colors.textDim }]} numberOfLines={1}>
              {item.sub}
            </Text>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

/** Secondary hubs kept one tap away without a heavy wall of cards. */
function HubRail({ onOpen }: { onOpen: (item: Shortcut) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.section}>
      <SectionHeading eyebrow="MORE HUBS" title="Beyond the feed" tint={neon.blue} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.exploreRail}
      >
        {SPOTLIGHT_ITEMS.map((item) => (
          <PressableScale
            key={item.title}
            onPress={() => onOpen(item)}
            accessibilityLabel={`Open ${item.title}`}
            style={styles.exploreChip}
          >
            <View style={[styles.exploreIcon, { backgroundColor: alpha(item.tint, 0.16) }]}>
              <Ionicons name={item.icon} size={16} color={item.tint} />
            </View>
            <View style={styles.exploreCopy}>
              <Text style={[styles.exploreTitle, { color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.exploreSub, { color: colors.textMuted }]} numberOfLines={1}>
                {item.sub}
              </Text>
            </View>
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { tabBarHeight } = useTabBarMetrics();
  const navigation = useNavigation<any>();
  const { width: screenWidth } = useWindowDimensions();
  const compactHeader = screenWidth < 380;
  const { colors, isLaunch, isChristmas, isLaunchSeason } = useTheme();
  const primaryColor = isLaunch ? neon.cyan : isChristmas ? neon.blue : colors.primary || neon.violet;
  const reducedMotion = useReducedMotion();
  const ticker = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedMotion) {
      ticker.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ticker, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(ticker, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, ticker]);

  const { signedIn } = useSocialAuth();
  const { guest } = useGuest();
  const homeKey = `home:${signedIn ? 'in' : 'out'}:v1`;
  const cachedHome = useRef(getScreenCache<HomeBundle>(homeKey, HOME_CACHE_TTL)).current;

  const [trending, setTrending] = useState<Anime[]>(cachedHome?.trending ?? []);
  const [popular, setPopular] = useState<Anime[]>(cachedHome?.popular ?? []);
  const [seasonal, setSeasonal] = useState<Anime[]>(cachedHome?.seasonal ?? []);
  const [topRated, setTopRated] = useState<Anime[]>(cachedHome?.topRated ?? []);
  const [upcoming, setUpcoming] = useState<Anime[]>(cachedHome?.upcoming ?? []);
  const [continueWatching, setContinueWatching] = useState<{ entry: WatchlistItem; anime: Anime }[]>(
    cachedHome?.continueWatching ?? []
  );
  const [aotd, setAotd] = useState<AnimeOfTheDay | null>(cachedHome?.aotd ?? null);

  const [category, setCategory] = useState<HomeCategory>('forYou');
  const [user, setUser] = useState<User | null>(cachedHome?.user ?? null);
  const [unread, setUnread] = useState(cachedHome?.unread ?? 0);
  const displayName = user?.username || guest?.username?.replace(/^Guest\s+/, 'Guest ') || null;
  const [updateRelease, setUpdateRelease] = useState<UpdateRelease | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [loading, setLoading] = useState(!cachedHome);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHome = useCallback(async (): Promise<HomeBundle> => {
    const [trendingRes, popularRes, seasonalRes, topRes, upcomingRes, aotdRes] = await Promise.all([
      api.trending.get(12).catch(() => [] as Anime[]),
      api.popular.get(12).catch(() => [] as Anime[]),
      api.seasonal.get(12).catch(() => [] as Anime[]),
      api.topRated.get(12).catch(() => [] as Anime[]),
      api.upcoming.get(1, 12).then((p) => p.media).catch(() => [] as Anime[]),
      api.fun.animeOfTheDay().catch(() => null),
    ]);

    const current = await getCurrentUser();
    let continueWatching: { entry: WatchlistItem; anime: Anime }[] = [];
    let unread = 0;

    if (current) {
      const [watchlist, count] = await Promise.all([
        api.watchlist.get().catch(() => [] as WatchlistItem[]),
        api.notifications.unreadCount().catch(() => 0),
      ]);
      unread = count;

      const active = watchlist
        .filter((w) => w.status === 'CURRENT' || w.status === 'REWATCHING')
        .slice(0, 10);
      if (active.length > 0) {
        const media = await api.batch(active.map((w) => w.mediaId)).catch(() => [] as Anime[]);
        const byId = new Map(media.map((m) => [m.id, m]));
        continueWatching = active
          .filter((w) => byId.has(w.mediaId))
          .map((w) => ({ entry: w, anime: byId.get(w.mediaId)! }));
      }
    }

    return {
      trending: trendingRes,
      popular: popularRes,
      seasonal: seasonalRes,
      topRated: topRes,
      upcoming: upcomingRes,
      aotd: aotdRes,
      user: current,
      unread,
      continueWatching,
    };
  }, []);

  const loadHome = useCachedLoader<HomeBundle>(homeKey, fetchHome, HOME_CACHE_TTL);

  const applyHome = useCallback((data: HomeBundle) => {
    setTrending(data.trending);
    setPopular(data.popular);
    setSeasonal(data.seasonal);
    setTopRated(data.topRated);
    setUpcoming(data.upcoming);
    setAotd(data.aotd);
    setUser(data.user);
    setUnread(data.unread);
    setContinueWatching(data.continueWatching);
    setError(null);
  }, []);

  const runHomeLoad = useCallback(
    async (force = false) => {
      try {
        const { data } = await loadHome(force);
        applyHome(data);
      } catch (e: any) {
        setError(e?.message || 'Could not load home feed');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [applyHome, loadHome]
  );

  // A focus event also fires on first mount, so there is no separate mount fetch.
  // When the in-memory snapshot is fresh, loadHome returns it without network.
  useFocusEffect(useCallback(() => { void runHomeLoad(); }, [runHomeLoad]));

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const release = await checkForUpdate();
          if (!alive) return;
          setUpdateRelease(release);
          if (release?.updateAvailable) {
            const ready = await getReadyUpdate(release).catch(() => null);
            if (alive) setUpdateReady(!!ready);
          } else if (release?.rollback) {
            const ready = await getReadyUpdate(release).catch(() => null);
            if (alive) setUpdateReady(!!ready);
          } else {
            setUpdateReady(false);
          }
        } catch {
          // ignore update check failures on home
        }
      })();
      return () => { alive = false; };
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    void runHomeLoad(true);
  };

  const openBrowse = (mode: string, title: string) =>
    navigation.navigate('Browse', { mode, title });

  const openShortcut = (item: Shortcut) => navigation.navigate(item.route, item.params);

  const featured = trending[0];
  const heroAccent = featured?.coverImage?.color || primaryColor;
  const tickerX = ticker.interpolate({ inputRange: [0, 1], outputRange: [0, -52] });

  if (error && trending.length === 0) {
    return <ErrorView message={error} onRetry={() => void runHomeLoad(true)} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={heroAccent} tintAlt={primaryColor} intensity={1.1} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarHeight + 16 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={primaryColor} />
        }
      >
        {/* New premium hero masthead */}
        <FadeInView delay={0} duration={520} offset={12}>
          <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
            <View style={styles.brandCopy}>
              <View style={[styles.eyebrowPill, { backgroundColor: alpha(primaryColor, 0.12), borderColor: alpha(primaryColor, 0.18) }]}>
                <Text style={[styles.eyebrow, { color: primaryColor }]}>✨ YOUR ANIME WORLD</Text>
              </View>
              <Text style={[styles.brand, { fontSize: compactHeader ? 30 : 38, color: colors.text }]}>Zyni<Text style={{ color: primaryColor }}>Verse</Text></Text>
              <Text style={[styles.greeting, { color: colors.textMuted }]}>
                {displayName
                  ? `Hey ${displayName}, ready for your next anime?`
                  : 'Discover anime. Track episodes. Find your fandom.'}
              </Text>
            </View>
            <View style={[styles.headerActions, { gap: compactHeader ? 6 : 8 }]}>
              <HeaderAction icon="search" tint={neon.blue} label="Search" onPress={() => navigation.navigate('Search')} compact={compactHeader} />
              <HeaderAction icon="notifications" tint={neon.magenta} label="Notifications" onPress={() => navigation.navigate('Notifications')} compact={compactHeader} badge={unread} />
            </View>
          </View>
        </FadeInView>

        {featured ? (
          <FadeInView delay={40} duration={500}>
            <TouchableOpacity activeOpacity={0.94} onPress={() => navigation.navigate('AnimeDetail', { id: featured.id, title: animeTitle(featured) })} style={styles.heroCardWrap}>
              <View style={[styles.heroCard, { backgroundColor: alpha(primaryColor, 0.1), borderColor: alpha(primaryColor, 0.16) }]}>
                <SafeImage uri={animePoster(featured)} fallbackLabel={animeTitle(featured)} style={styles.heroImage} accessibilityLabel={animeTitle(featured)} />
                <PosterShade tint="#140C20" opacity={0.94} start={0.12} />
                <View style={styles.heroContentNew}>
                  <View style={[styles.heroBadgeNew, { backgroundColor: alpha('#FFFFFF', 0.18) }]}>
                    <Text style={styles.heroBadgeTextNew}>🔥 TRENDING #1</Text>
                  </View>
                  <Text style={styles.heroTitleNew} numberOfLines={2}>{animeTitle(featured)}</Text>
                  <Text style={styles.heroMetaNew} numberOfLines={1}>
                    {(featured.episodes ? `${featured.episodes} eps` : featured.status || 'Anime')}{featured.averageScore ? `  •  ★ ${formatScore(featured.averageScore)}` : ''}
                  </Text>
                  <View style={styles.heroActions}>
                    <View style={[styles.heroPrimaryBtn, { backgroundColor: primaryColor }]}>
                      <Ionicons name="play" size={16} color="#FFFFFF" />
                      <Text style={styles.heroPrimaryText}>Explore Now</Text>
                    </View>
                    <View style={styles.heroSecondaryBtn}>
                      <Ionicons name="bookmark-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.heroSecondaryText}>Track</Text>
                    </View>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          </FadeInView>
        ) : null}

        {/* Category switch keeps the home feed short and purposeful. */}
        <FadeInView delay={40} duration={460}>
          <View style={styles.section}>
            <SectionHeading eyebrow="CHOOSE YOUR LANE" title="What brings you here today?" tint={primaryColor} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryRow}
            >
              {CATEGORY_ITEMS.map((item) => {
                const active = category === item.key;
                return (
                  <PressableScale
                    key={item.key}
                    onPress={() => setCategory(item.key)}
                    accessibilityLabel={`Show ${item.label}`}
                    style={[
                      styles.categoryChip,
                      {
                        borderColor: active ? alpha(item.tint, 0.65) : alpha(colors.border, 0.9),
                        backgroundColor: active ? alpha(item.tint, 0.18) : alpha(colors.surface, 0.72),
                      },
                    ]}
                  >
                    <Ionicons name={item.icon} size={15} color={item.tint} />
                    <Text
                      style={[
                        styles.categoryText,
                        { color: active ? colors.text : colors.textMuted },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>
        </FadeInView>

        {(updateRelease?.updateAvailable || updateRelease?.rollback || updateReady) && (
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => navigation.navigate('Update')}
            style={styles.updateCard}
          >
            <View style={[styles.updateIcon, { backgroundColor: alpha(primaryColor, 0.18) }]}>
              <Ionicons name="arrow-down-circle" size={20} color={primaryColor} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.updateTitle, { color: colors.text }]}>
                {updateReady
                  ? `Update ${updateRelease?.latestVersionName || ''} ready to install`
                  : updateRelease?.rollback
                    ? `Stable build ${updateRelease?.latestVersionName || ''} available`
                    : `Update ${updateRelease?.latestVersionName || ''} available`}
              </Text>
              <Text style={[styles.updateSub, { color: colors.textMuted }]}>
                Tap to open the updater. Your data stays safe.
              </Text>
            </View>
            <Text style={{ color: primaryColor, fontSize: fontSize.sm, fontWeight: '700' }}>View</Text>
          </TouchableOpacity>
        )}

        {/* NOW AIRING ink ticker — the app's signature editorial strip. */}
        {(category === 'forYou' || category === 'anime') && (
          <FadeInView delay={70} duration={460} offset={14} style={styles.tickerWrap}>
            <GlassPanel
              tint={heroAccent}
              shimmer={!reducedMotion}
              style={[styles.tickerRail, { borderColor: alpha(heroAccent, 0.35) }]}
            >
              <View style={[styles.tickerTag, { backgroundColor: heroAccent }]}>
                <Text style={styles.tickerTagText}>NOW AIRING</Text>
              </View>
              <View style={styles.tickerWindow}>
                <Animated.View style={[styles.tickerTrack, { transform: [{ translateX: tickerX }] }]}>
                  <Text style={[styles.tickerText, { color: colors.textMuted }]} numberOfLines={1}>
                    {featured ? `${animeTitle(featured)}  ✦  ${seasonal[0] ? animeTitle(seasonal[0]) : 'Fresh episodes every week'}  ✦  ` : 'Fresh episodes every week  ✦  '}
                    {featured ? animeTitle(featured) : 'ZyniVerse manga panel feed'}
                  </Text>
                </Animated.View>
              </View>
            </GlassPanel>
          </FadeInView>
        )}

        {/* Dub Hub — near the top, one strong banner */}
        {(category === 'forYou' || category === 'dub') && (
        <FadeInView delay={130} duration={520}>
          <PressableScale
            onPress={() => navigation.navigate('HindiDub', { tab: 'all' })}
            style={styles.dubWrap}
          >
            <NeonSurface tint={neon.amber} active style={styles.dubCard}>
              <View pointerEvents="none" style={[styles.dubOrb, { backgroundColor: alpha(neon.magenta, 0.18) }]} />
              <View style={[styles.dubIcon, { backgroundColor: alpha(neon.amber, 0.2) }]}>
                <Ionicons name="mic" size={22} color={neon.amber} />
              </View>
              <View style={styles.dubCopy}>
                <Text style={styles.dubKicker}>DUB HUB</Text>
                <Text style={[styles.dubTitle, { color: colors.text }]}>Dubs, without the hunt</Text>
                <Text style={[styles.dubSub, { color: colors.textMuted }]}>
                  Hindi · Tamil · Telugu · English — verified, all in one place.
                </Text>
              </View>
              <View style={[styles.dubCta, { backgroundColor: alpha(neon.amber, 0.18) }]}>
                <Text style={{ color: neon.amber, fontSize: 12, fontWeight: '800' }}>Open</Text>
                <Ionicons name="arrow-forward" size={14} color={neon.amber} />
              </View>
            </NeonSurface>
          </PressableScale>
        </FadeInView>
        )}

        {(category === 'forYou' || category === 'anime') && continueWatching.length > 0 && (
          <FadeInView delay={160} duration={500}>
            <View style={styles.section}>
              <SectionHeading eyebrow="PICK UP WHERE YOU LEFT" title="Continue Watching" tint={primaryColor} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hScroll}>
                {continueWatching.map(({ entry, anime }) => (
                  <PressableScale
                    key={entry.mediaId}
                    onPress={() =>
                      navigation.navigate('AnimeDetail', {
                        id: anime.id,
                        title: animeTitle(anime),
                      })
                    }
                    style={styles.continueCard}
                  >
                    <NeonSurface tint={primaryColor} style={styles.continueImageWrap}>
                      <SafeImage
                        uri={animePoster(anime)}
                        style={styles.continueImage}
                        fallbackLabel={animeTitle(anime)}
                      />
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${
                                entry.total > 0
                                  ? Math.min(100, (entry.progress / entry.total) * 100)
                                  : 0
                              }%`,
                              backgroundColor: primaryColor,
                            },
                          ]}
                        />
                      </View>
                    </NeonSurface>
                    <Text style={[styles.continueTitle, { color: colors.text }]} numberOfLines={2}>
                      {animeTitle(anime)}
                    </Text>
                    <Text style={[styles.continueMeta, { color: colors.textDim }]}>
                      Ep {entry.progress}
                      {entry.total ? ` / ${entry.total}` : ''}  {LIST_STATUS_LABEL[entry.status]}
                    </Text>
                  </PressableScale>
                ))}
              </ScrollView>
            </View>
          </FadeInView>
        )}

        {(category === 'forYou' || category === 'anime') && isChristmas && (
          <ChristmasBanner
            onPress={() =>
              navigation.navigate('Browse', { mode: 'trending', title: 'Christmas Specials' })
            }
          />
        )}

        {/* Anime of the Day */}
        {(category === 'forYou' || category === 'anime') && aotd?.anime && (
          <FadeInView delay={190} duration={500}>
            <View style={styles.section}>
              <SectionHeading eyebrow="CURATED FOR YOU" title="Anime of the Day" tint={neon.amber} />
              <PressableScale
                onPress={() =>
                  navigation.navigate('AnimeDetail', {
                    id: aotd.anime.id,
                    title: aotd.anime.title,
                  })
                }
                style={styles.aotdWrap}
              >
                <NeonSurface tint={neon.amber} style={styles.aotdCard}>
                  <SafeImage uri={aotd.anime.image} style={styles.aotdImage} fallbackLabel={aotd.anime.title} />
                  <View style={styles.aotdBody}>
                    <Text style={[styles.aotdTitle, { color: colors.text }]} numberOfLines={2}>
                      {aotd.anime.title}
                    </Text>
                    <Text style={[styles.aotdMeta, { color: colors.textMuted }]} numberOfLines={1}>
                      {[
                        aotd.anime.format,
                        aotd.anime.episodes ? `${aotd.anime.episodes} eps` : null,
                        aotd.anime.score ? `${(aotd.anime.score / 10).toFixed(1)} ★` : null,
                      ]
                        .filter(Boolean)
                        .join('  ')}
                    </Text>
                    <Text style={[styles.aotdWhy, { color: colors.textDim }]} numberOfLines={2}>
                      {aotd.why}
                    </Text>
                    <View style={styles.aotdGenres}>
                      {(aotd.anime.genres || []).slice(0, 2).map((g) => (
                        <View key={g} style={[styles.aotdChip, { backgroundColor: alpha(neon.amber, 0.14) }]}>
                          <Text style={[styles.aotdChipText, { color: neon.amber }]}>{g}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                </NeonSurface>
              </PressableScale>
            </View>
          </FadeInView>
        )}

        {(category === 'forYou' || category === 'community') && !user && (
          <FadeInView delay={210} duration={500}>
            <PressableScale onPress={() => navigation.navigate('Login')} style={styles.loginWrap}>
              <NeonSurface tint={primaryColor} style={styles.loginCard}>
                <View style={[styles.loginIcon, { backgroundColor: alpha(primaryColor, 0.18) }]}>
                  <Ionicons name="person-add" size={20} color={primaryColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.loginTitle, { color: colors.text }]}>Sync your anime list</Text>
                  <Text style={[styles.loginSubtitle, { color: colors.textMuted }]}>
                    Save progress, rate shows and join the fandom.
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={18} color={primaryColor} />
              </NeonSurface>
            </PressableScale>
          </FadeInView>
        )}

        {/* Three plain-language actions: the fastest way to understand the app. */}
        {category === 'forYou' && (
          <FadeInView delay={80} duration={480}>
            <View style={styles.section}>
              <SectionHeading eyebrow="START HERE" title="Three ways to jump in" tint={primaryColor} />
              <View style={styles.startRow}>
                {START_ITEMS.map((item, index) => (
                  <FadeInView
                    key={item.title}
                    delay={100 + index * 60}
                    duration={380}
                    offset={10}
                    style={styles.startCol}
                  >
                    <PressableScale
                      onPress={() => openShortcut(item)}
                      accessibilityLabel={`Open ${item.title}`}
                    >
                      <NeonSurface tint={item.tint} style={styles.startCard}>
                        <View
                          style={[
                            styles.startIcon,
                            { backgroundColor: alpha(item.tint, 0.16) },
                          ]}
                        >
                          <Ionicons name={item.icon} size={20} color={item.tint} />
                        </View>
                        <Text
                          style={[styles.startTitle, { color: colors.text }]}
                          numberOfLines={2}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={[styles.startSub, { color: colors.textMuted }]}
                          numberOfLines={3}
                        >
                          {item.sub}
                        </Text>
                      </NeonSurface>
                    </PressableScale>
                  </FadeInView>
                ))}
              </View>


            </View>
          </FadeInView>
        )}

        {(category === 'forYou' || category === 'anime') && (
          <>
            <FadeInView delay={250} duration={520} offset={18}>
              <ShowcaseRail
                title="Trending Now"
                subtitle="What everyone is bingeing today"
                anime={trending}
                variant="trending"
                accent={isLaunch ? neon.cyan : isChristmas ? neon.blue : undefined}
                onSeeAll={() => openBrowse('trending', 'Trending Now')}
              />
            </FadeInView>
            <FadeInView delay={290} duration={520} offset={18}>
              <ShowcaseRail
                title="Popular This Season"
                subtitle="Ranked by fandom heat"
                anime={popular}
                variant="popular"
                onSeeAll={() => openBrowse('popular', 'Popular')}
              />
            </FadeInView>
          </>
        )}

        {category === 'anime' && (
          <>
            <FadeInView delay={330} duration={520} offset={18}>
              <ShowcaseRail
                title="This Season"
                subtitle="Fresh episodes, week by week"
                anime={seasonal}
                variant="seasonal"
                accent={isChristmas ? neon.blue : undefined}
                onSeeAll={() => openBrowse('seasonal', 'This Season')}
              />
            </FadeInView>
            <FadeInView delay={370} duration={520} offset={18}>
              <ShowcaseRail
                title="Top Rated"
                subtitle="The all-time greats"
                anime={topRated}
                variant="topRated"
                onSeeAll={() => openBrowse('top-rated', 'Top Rated')}
              />
            </FadeInView>
            <FadeInView delay={410} duration={520} offset={18}>
              <ShowcaseRail
                title="Upcoming"
                subtitle="Set your reminders now"
                anime={upcoming}
                variant="upcoming"
                onSeeAll={() => openBrowse('upcoming', 'Upcoming')}
              />
            </FadeInView>
          </>
        )}

        {category === 'dub' && (
          <FadeInView delay={250} duration={500}>
            <ShortcutGrid
              eyebrow="DUB INDEX"
              title="Every dub tool, one tap away"
              items={DUB_SHORTCUTS}
              accent={neon.amber}
              onPress={openShortcut}
            />
          </FadeInView>
        )}

        {category === 'community' && (
          <FadeInView delay={250} duration={500}>
            <ShortcutGrid
              eyebrow="LIVE FANDOM"
              title="Meet the community"
              items={COMMUNITY_SHORTCUTS}
              accent={neon.magenta}
              onPress={openShortcut}
            />
          </FadeInView>
        )}

        {category === 'community' && (
          <FadeInView delay={300} duration={480}>
            <SocialPulse />
          </FadeInView>
        )}

        {category === 'tools' && (
          <FadeInView delay={250} duration={500}>
            <ShortcutGrid
              eyebrow="YOUR TOOLKIT"
              title="Everything, neatly grouped"
              items={TOOL_SHORTCUTS}
              accent={neon.indigo}
              onPress={openShortcut}
            />
          </FadeInView>
        )}

        {category === 'forYou' && (
          <>
            <FadeInView delay={420} duration={480}>
              <HubRail onOpen={openShortcut} />
            </FadeInView>
            <FadeInView delay={460} duration={480}>
              <SocialPulse />
            </FadeInView>
          </>
        )}

        <AdBanner placement="home-bottom" />
      </ScrollView>

      {isChristmas && <Snowfall />}
      {isLaunchSeason && <LaunchGlow />}
    </View>
  );
}

function HeaderAction({
  icon,
  tint,
  label,
  onPress,
  compact,
  badge,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  onPress: () => void;
  compact: boolean;
  badge?: number;
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityLabel={label}
      style={[
        styles.iconButton,
        compact && styles.iconButtonCompact,
        { backgroundColor: alpha(colors.surface, 0.9), borderColor: alpha(tint, 0.3) },
      ]}
    >
      <Ionicons name={icon} size={compact ? 16 : 18} color={tint} />
      {!!badge && badge > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = themed(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: space.comfortable,
    paddingBottom: space.cozy,
    gap: space.cozy,
  },
  brandCopy: { flex: 1 },
  eyebrowPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, marginBottom: 10 },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  brand: {
    color: colors.text,
    fontWeight: '800',
    letterSpacing: 0.4,
    marginTop: 2,
  },
  greeting: {
    fontSize: fontSize.sm,
    marginTop: 2,
  },
  xmasLights: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 6,
  },
  xmasBulb: {
    width: 5,
    height: 5,
    borderRadius: 3,
    opacity: 0.9,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    paddingTop: 4,
    maxWidth: 190,
    rowGap: 8,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonCompact: { width: 36, height: 36 },
  heroCardWrap: { paddingHorizontal: space.comfortable, marginTop: 6, marginBottom: 10 },
  heroCard: { height: 220, borderRadius: 30, overflow: 'hidden', borderWidth: 1 },
  heroImage: { width: '100%', height: '100%', position: 'absolute' },
  heroOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(24,16,36,0.30)' },
  heroContentNew: { flex: 1, justifyContent: 'flex-end', padding: 18 },
  heroBadgeNew: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, marginBottom: 10 },
  heroBadgeTextNew: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  heroTitleNew: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', lineHeight: 34, letterSpacing: -0.8, maxWidth: '88%' },
  heroMetaNew: { color: 'rgba(255,255,255,0.86)', fontSize: 13, marginTop: 8, fontWeight: '600' },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  heroPrimaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16 },
  heroPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  heroSecondaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  heroSecondaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  pulseSection: { marginBottom: space.section },
  pulseHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space.comfortable,
    marginBottom: space.cozy,
  },
  pulseEyebrow: { fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  pulseCaption: { fontSize: 12 },
  pulseRail: {
    paddingHorizontal: space.comfortable,
    gap: space.comfortable,
  },
  pulseItem: { alignItems: 'center', width: 76 },
  pulseRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(colors.surface, 0.9),
  },
  pulseCore: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseTitle: { fontSize: 12.5, fontWeight: '800', marginTop: 6 },
  pulseSub: { fontSize: 11.5, marginTop: 1 },
  updateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: space.comfortable,
    marginBottom: space.comfortable,
    paddingHorizontal: space.cozy,
    paddingVertical: 12,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.34),
    backgroundColor: alpha(colors.surface, 0.82),
  },
  updateIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  updateTitle: { fontSize: fontSize.sm, fontWeight: '800' },
  updateSub: { fontSize: fontSize.xs, marginTop: 2 },
  tickerWrap: {
    marginHorizontal: space.comfortable,
    marginBottom: 10,
  },
  tickerRail: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    borderWidth: 1,
    borderRadius: radius.chip,
    overflow: 'hidden',
  },
  tickerTag: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  tickerTagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  tickerWindow: {
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 8,
  },
  tickerTrack: {
    width: 900,
  },
  tickerText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  heroWrap: {
    marginHorizontal: space.comfortable,
    marginBottom: space.comfortable,
    borderRadius: radius.stage,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    ...lift('#98A2B3', 0.16, 14),
  },
  hero: {
    justifyContent: 'flex-end',
  },
  heroImageRadius: {
    borderRadius: radius.stage,
  },
  heroInkSpine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 0,
  },
  heroInkCut: {
    position: 'absolute',
    width: 0,
    height: 0,
  },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20,24,35,0.28)',
  },
  heroGlow: {
    position: 'absolute',
    left: -40,
    bottom: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
  },
  heroHalo: {
    position: 'absolute',
    top: -58,
    right: -42,
    opacity: 0.35,
  },
  heroContent: { padding: space.comfortable, gap: 6 },
  heroBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  heroBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 2,
  },
  heroBadgeText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7 },
  heroScore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  heroScoreText: { fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
  heroScoreStar: { fontSize: 12, fontWeight: '900' },
  heroTitle: { color: '#ffffff', fontSize: fontSize.xxl, fontWeight: '800', lineHeight: 30 },
  heroMeta: { color: 'rgba(255,255,255,0.8)', fontSize: fontSize.xs, fontWeight: '600' },
  dubWrap: { marginHorizontal: space.comfortable, marginBottom: space.section },
  dubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: space.comfortable,
  },
  dubOrb: { position: 'absolute', top: -50, right: -30, width: 150, height: 150, borderRadius: 75 },
  dubIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dubCopy: { flex: 1 },
  dubKicker: { color: neon.amber, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  dubTitle: { fontSize: fontSize.md, fontWeight: '800', marginTop: 2 },
  dubSub: { fontSize: 12.5, marginTop: 2 },
  dubCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
  },
  section: { marginBottom: space.section },
  hScroll: { paddingHorizontal: space.comfortable, gap: spacing.sm },
  continueCard: { width: 128 },
  continueImageWrap: { width: 128, height: 180 },
  continueImage: { width: '100%', height: '100%' },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  progressFill: { height: '100%' },
  continueTitle: { fontSize: fontSize.sm, fontWeight: '700', marginTop: spacing.xs, lineHeight: 17 },
  continueMeta: { fontSize: 12, marginTop: 2 },
  aotdWrap: { marginHorizontal: space.comfortable },
  aotdCard: { flexDirection: 'row', overflow: 'hidden' },
  aotdImage: { width: 104, height: 148 },
  aotdBody: { flex: 1, padding: space.cozy, justifyContent: 'center' },
  aotdTitle: { fontSize: fontSize.md, fontWeight: '800', lineHeight: 21 },
  aotdMeta: { fontSize: 12, marginTop: 3 },
  aotdWhy: { fontSize: 12, lineHeight: 15, marginTop: 6, fontStyle: 'italic' },
  aotdGenres: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, gap: 5 },
  aotdChip: { borderRadius: borderRadius.full, paddingHorizontal: 8, paddingVertical: 3 },
  aotdChipText: { fontSize: 12, fontWeight: '700' },
  loginWrap: { marginHorizontal: space.comfortable, marginBottom: space.section },
  loginCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: space.comfortable },
  loginIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  loginTitle: { fontSize: fontSize.md, fontWeight: '800' },
  loginSubtitle: { fontSize: 12.5, marginTop: 2 },
  exploreRail: { paddingHorizontal: space.comfortable, gap: spacing.sm },
  exploreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: alpha(colors.border, 0.8),
    backgroundColor: alpha(colors.surface, 0.72),
  },
  exploreIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  exploreTitle: { fontSize: 12, fontWeight: '800' },
  exploreSub: { fontSize: 11.5, marginTop: 1 },
  categoryRow: {
    paddingHorizontal: space.comfortable,
    gap: spacing.sm,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  categoryText: {
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: space.comfortable,
    gap: spacing.sm,
  },
  shortcutTile: {
    width: '47%',
    flexGrow: 0,
  },
  shortcutSurface: {
    padding: space.cozy,
    borderRadius: radius.card,
    minHeight: 88,
  },
  shortcutIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  shortcutTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  shortcutTitle: {
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  shortcutSub: {
    fontSize: fontSize.xs,
    marginTop: 2,
    lineHeight: 14,
  },
  startRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: space.comfortable,
  },
  startCol: {
    flex: 1,
    minWidth: 0,
  },
  startCard: {
    padding: space.cozy,
    minHeight: 128,
  },
  startIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  startTitle: {
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 17,
  },
  startSub: {
    fontSize: 11.5,
    lineHeight: 15,
    marginTop: 4,
  },
  valueRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: space.comfortable,
    marginTop: 12,
  },
  valuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  valueText: {
    fontSize: 11,
    fontWeight: '600',
  },
  exploreCopy: {
    minWidth: 0,
    flexShrink: 1,
  },
}));
