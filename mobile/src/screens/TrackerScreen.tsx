import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIST_PERF } from '../utils/listPerf';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import SafeImage from '../components/SafeImage';
import PressableScale from '../components/PressableScale';
import AnimatedTabBar, { type AnimatedTabItem } from '../components/AnimatedTabBar';
import ErrorView from '../components/ErrorView';
import { useTheme } from '../hooks/useTheme';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { colors, spacing, fontSize, borderRadius } from '../theme';
import { api } from '../services/api';
import { directBatch, directSuggestions } from '../services/anilistDirect';
import { animePoster, animeTitle, cleanText, formatScore, timeAgo } from '../utils/helpers';
import type { Anime, DiscoveredReview, ListStatus } from '../types';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import FadeInView from '../components/FadeInView';

type TrackerStatus = 'Watching' | 'Planned' | 'Completed' | 'Dropped';
type TrackerTab = 'list' | 'discover' | 'reviews';
type ReviewSort = 'top' | 'recent';

interface TrackerEntry {
  animeId: number;
  title: string;
  image?: string;
  status: TrackerStatus;
  progress: number;
  total?: number;
}

interface CommunityEpisode {
  id: string;
  mediaId: number;
  episode: number;
  title?: string | null;
  watchedAt: string;
  user?: { username?: string | null } | null;
}

interface Suggestion {
  id: number;
  title?: string;
  titleRomaji?: string;
  poster?: string;
  format?: string;
  year?: number;
  episodes?: number;
}

const STATUSES: TrackerStatus[] = ['Watching', 'Planned', 'Completed', 'Dropped'];
const FILTERS = ['All', ...STATUSES] as const;
type Filter = (typeof FILTERS)[number];

const STATUS_TO_SERVER: Record<TrackerStatus, ListStatus> = {
  Watching: 'CURRENT',
  Planned: 'PLANNING',
  Completed: 'COMPLETED',
  Dropped: 'DROPPED',
};

function toTrackerStatus(value?: string | null): TrackerStatus {
  if (value === 'PLANNING') return 'Planned';
  if (value === 'COMPLETED') return 'Completed';
  if (value === 'DROPPED') return 'Dropped';
  // PAUSED and REWATCHING still belong in the "watching" lane on mobile.
  return 'Watching';
}

const TRACKER_TABS: AnimatedTabItem<TrackerTab>[] = [
  { key: 'list', label: 'My List', emoji: '📺' },
  { key: 'discover', label: 'Discover', emoji: '✨' },
  { key: 'reviews', label: 'Reviews', emoji: '💬' },
];

const REVIEW_SORTS: AnimatedTabItem<ReviewSort>[] = [
  { key: 'top', label: 'Top' },
  { key: 'recent', label: 'Recent' },
];

const STATUS_TINT: Record<TrackerStatus, string> = {
  Watching: '#22d3ee',
  Planned: '#f59e0b',
  Completed: '#22c55e',
  Dropped: '#f87171',
};

export default function TrackerScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors: theme } = useTheme();
  const { signedIn } = useSocialAuth();

  const [entries, setEntries] = useState<TrackerEntry[]>([]);
  const [pulse, setPulse] = useState<CommunityEpisode[]>([]);
  const [filter, setFilter] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const mounted = useRef(true);

  const [tab, setTab] = useState<TrackerTab>('list');
  const [seasonal, setSeasonal] = useState<Anime[]>([]);
  const [seasonalLoading, setSeasonalLoading] = useState(false);
  const [seasonalRefreshing, setSeasonalRefreshing] = useState(false);
  const [seasonalError, setSeasonalError] = useState<string | null>(null);
  const [reviews, setReviews] = useState<DiscoveredReview[]>([]);
  const [reviewSort, setReviewSort] = useState<ReviewSort>('top');
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsRefreshing, setReviewsRefreshing] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setListError(null);
      try {
        const items = await api.watchlist.get();
        const ids = items
          .map((item) => Number(item.mediaId))
          .filter((id) => Number.isFinite(id) && id > 0)
          .slice(0, 50);

        // Watchlist rows store only ids, so hydrate covers/titles from AniList.
        // A failure here is cosmetic: the tracker still renders with safe labels.
        const meta = new Map<number, any>();
        if (ids.length > 0) {
          try {
            const media = await directBatch(ids);
            for (const item of media || []) {
              if (Number(item?.id) > 0) meta.set(Number(item.id), item);
            }
          } catch {
            // Offline or rate-limited — keep id-based labels.
          }
        }

        const next: TrackerEntry[] = items
          .filter((item) => Number(item.mediaId) > 0)
          .map((item) => {
            const media = meta.get(Number(item.mediaId));
            const title = animeTitle(media);
            return {
              animeId: Number(item.mediaId),
              title: title === 'Unknown' ? `Anime #${item.mediaId}` : title,
              image: animePoster(media),
              status: toTrackerStatus(item.status),
              progress: Number(item.progress) || 0,
              total: Number(item.total) > 0 ? Number(item.total) : media?.episodes || undefined,
            };
          });

        if (mounted.current) setEntries(next);
      } catch (e: unknown) {
        if (mounted.current) {
          setListError(e instanceof Error ? e.message : 'Could not load your tracker.');
        }
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [signedIn]
  );

  const loadPulse = useCallback(async () => {
    try {
      const rows = await api.track.community(6);
      if (mounted.current) setPulse(Array.isArray(rows) ? rows : []);
    } catch {
      // The community pulse is a bonus surface; never block the personal list.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      void loadPulse();
    }, [load, loadPulse])
  );

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await directSuggestions(needle);
        if (alive && mounted.current) {
          setSuggestions(
            (results || [])
              .filter((item: Suggestion) => Number(item?.id) > 0)
              .slice(0, 8)
              .map((item: Suggestion) => ({
                id: Number(item.id),
                title: item.title || item.titleRomaji || 'Untitled',
                titleRomaji: item.titleRomaji,
                poster: item.poster,
                format: item.format,
                year: item.year,
                episodes: item.episodes,
              }))
          );
        }
      } catch {
        if (alive && mounted.current) setSuggestions([]);
      } finally {
        if (alive && mounted.current) setSearching(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const requireAuth = useCallback(() => {
    if (signedIn) return true;
    navigation.navigate('Login');
    return false;
  }, [navigation, signedIn]);

  const addSuggestion = useCallback(
    async (item: Suggestion) => {
      if (!requireAuth()) return;
      try {
        await api.watchlist.add({
          mediaId: item.id,
          status: 'PLANNING',
          mediaTitle: item.title || 'Untitled',
          mediaImage: item.poster,
        });
        setQuery('');
        setSuggestions([]);
        await load(true);
      } catch (e: unknown) {
        Alert.alert('Could not track', e instanceof Error ? e.message : 'Please try again.');
      }
    },
    [load, requireAuth]
  );

  const watchingCount = useMemo(() => entries.filter(e=>e.status==='Watching').length, [entries]);
  const plannedCount = useMemo(() => entries.filter(e=>e.status==='Planned').length, [entries]);
  const completedCount = useMemo(() => entries.filter(e=>e.status==='Completed').length, [entries]);
  const visible = useMemo(
    () => (filter === 'All' ? entries : entries.filter((entry) => entry.status === filter)),
    [entries, filter]
  );

  const cycleStatus = useCallback(
    (entry: TrackerEntry) => {
      if (!requireAuth()) return;
      const next = STATUSES[(STATUSES.indexOf(entry.status) + 1) % STATUSES.length];
      setEntries((prev) =>
        prev.map((item) => (item.animeId === entry.animeId ? { ...item, status: next } : item))
      );
      void api.watchlist
        .edit({
          mediaId: entry.animeId,
          status: STATUS_TO_SERVER[next],
          total: entry.total,
          type: 'ANIME',
        })
        .then(() => load(false))
        .catch((e: unknown) => {
          setEntries((prev) =>
            prev.map((item) =>
              item.animeId === entry.animeId ? { ...item, status: entry.status } : item
            )
          );
          Alert.alert('Could not update', e instanceof Error ? e.message : 'Please try again.');
        });
    },
    [load, requireAuth]
  );

  const advance = useCallback(
    (entry: TrackerEntry) => {
      if (!requireAuth()) return;
      const cap = entry.total && entry.total > 0 ? entry.total : 9999;
      const progress = Math.min(cap, entry.progress + 1);
      const status: TrackerStatus =
        entry.total && progress >= entry.total ? 'Completed' : entry.status === 'Planned' ? 'Watching' : entry.status;

      setEntries((prev) =>
        prev.map((item) =>
          item.animeId === entry.animeId ? { ...item, progress, status } : item
        )
      );
      void (async () => {
        try {
          // Public episode mark + list progress in one flow. The server owns
          // both counts now, so they survive reinstalls and show in the pulse.
          await api.track.episode({
            mediaId: entry.animeId,
            episode: progress,
            title: entry.title,
            totalEpisodes: entry.total,
          });
          await api.watchlist.edit({
            mediaId: entry.animeId,
            status: STATUS_TO_SERVER[status],
            progress,
            total: entry.total,
            type: 'ANIME',
          });
          await loadPulse();
        } catch (e: unknown) {
          setEntries((prev) =>
            prev.map((item) =>
              item.animeId === entry.animeId
                ? { ...item, progress: entry.progress, status: entry.status }
                : item
            )
          );
          Alert.alert('Could not save progress', e instanceof Error ? e.message : 'Please try again.');
        }
      })();
    },
    [loadPulse, requireAuth]
  );

  const remove = useCallback(
    (entry: TrackerEntry) => {
      if (!requireAuth()) return;
      Alert.alert('Remove title?', `Remove ${entry.title} from your shared tracker?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setEntries((prev) => prev.filter((item) => item.animeId !== entry.animeId));
            void api.watchlist
              .remove(entry.animeId)
              .then(() => load(false))
              .catch((e: unknown) => {
                setEntries((prev) => [...prev, entry]);
                Alert.alert('Could not remove', e instanceof Error ? e.message : 'Please try again.');
              });
          },
        },
      ]);
    },
    [load, requireAuth]
  );

  const loadSeasonal = useCallback(async (refresh = false) => {
    if (refresh) setSeasonalRefreshing(true);
    else {
      setSeasonalLoading(true);
      setSeasonal([]);
    }
    setSeasonalError(null);
    try {
      const data = await api.seasonal.get(30);
      if (mounted.current) setSeasonal(Array.isArray(data) ? data : []);
    } catch {
      if (mounted.current) setSeasonalError('Could not load seasonal anime. Check your connection.');
    } finally {
      if (mounted.current) {
        setSeasonalLoading(false);
        setSeasonalRefreshing(false);
      }
    }
  }, []);

  const loadReviews = useCallback(async (sort: ReviewSort, refresh = false) => {
    if (refresh) setReviewsRefreshing(true);
    else {
      setReviewsLoading(true);
      setReviews([]);
    }
    setReviewsError(null);
    try {
      const data = await api.reviews.discover(sort, 20);
      if (mounted.current) setReviews(Array.isArray(data?.reviews) ? data.reviews : []);
    } catch {
      if (mounted.current) setReviewsError('Could not load reviews. Check your connection.');
    } finally {
      if (mounted.current) {
        setReviewsLoading(false);
        setReviewsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (tab === 'discover') void loadSeasonal();
    else if (tab === 'reviews') void loadReviews(reviewSort);
  }, [tab, reviewSort, loadSeasonal, loadReviews]);

  const trackedIds = useMemo(() => new Set(entries.map((entry) => entry.animeId)), [entries]);

  const trackSeasonal = useCallback(
    async (anime: Anime) => {
      if (!requireAuth()) return;
      if (trackedIds.has(anime.id)) {
        setTab('list');
        return;
      }
      try {
        await api.watchlist.add({
          mediaId: anime.id,
          status: 'PLANNING',
          mediaTitle: animeTitle(anime),
          mediaImage: animePoster(anime),
        });
        setTab('list');
        await load(true);
      } catch {
        Alert.alert('Could not track', 'Please try again.');
      }
    },
    [load, requireAuth, trackedIds]
  );

  const renderEntry = ({ item }: { item: TrackerEntry }) => {
    const tint = STATUS_TINT[item.status];
    return (
      <FadeInView delay={40} offset={10}>
        <NeonSurface tint={tint} style={styles.card}>
          <SafeImage uri={item.image} style={styles.poster} fallbackLabel={item.title} />
          <View style={styles.cardBody}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={[styles.sub, { color: theme.textDim }]}>
              {item.progress}{item.total ? ` / ${item.total}` : ''} episodes · Synced to your profile
            </Text>
            <View style={styles.actions}>
              <TouchableOpacity
                onPress={() => cycleStatus(item)}
                style={[styles.chip, { backgroundColor: `${tint}22`, borderColor: `${tint}66` }]}
              >
                <Text style={[styles.chipText, { color: tint }]}>{item.status}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => advance(item)} style={[styles.chip, { borderColor: theme.border }]}>
                <Text style={[styles.chipText, { color: theme.text }]}>+1 ep</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item)} accessibilityLabel={`Remove ${item.title}`}>
                <Text style={[styles.delete, { color: theme.textDim }]}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
        </NeonSurface>
      </FadeInView>
    );
  };

  const renderSeasonal = ({ item }: { item: Anime }) => {
    const title = animeTitle(item);
    const poster = animePoster(item);
    const meta = [
      item.format || null,
      item.seasonYear || item.startDate?.year ? String(item.seasonYear || item.startDate?.year) : null,
      item.averageScore ? `${formatScore(item.averageScore)} ★` : null,
    ]
      .filter((part): part is string => !!part)
      .join(' · ');
    const tracked = trackedIds.has(item.id);
    return (
      <NeonSurface tint={theme.primary} style={styles.discoverCard}>
        <PressableScale
          onPress={() => navigation.navigate('AnimeDetail', { id: item.id, title })}
          accessibilityLabel={title}
        >
          <SafeImage
            uri={poster}
            style={styles.discoverPoster}
            fallbackLabel={title}
            lookupTitle={title}
          />
          <Text style={[styles.discoverTitle, { color: theme.text }]} numberOfLines={2}>
            {title}
          </Text>
          <Text style={[styles.discoverMeta, { color: theme.textDim }]} numberOfLines={1}>
            {meta || 'Anime'}
          </Text>
        </PressableScale>
        <TouchableOpacity
          onPress={() => void trackSeasonal(item)}
          style={[
            styles.trackButton,
            { backgroundColor: tracked ? `${colors.primary}22` : theme.primary },
          ]}
        >
          <Text style={[styles.trackText, { color: tracked ? theme.text : '#08090f' }]}>
            {tracked ? 'In list' : 'Track'}
          </Text>
        </TouchableOpacity>
      </NeonSurface>
    );
  };

  const renderReview = ({ item }: { item: DiscoveredReview }) => {
    const title = item.title || item.mediaTitle || `Anime #${item.mediaId}`;
    const badgeTint = item.kind === 'short' ? colors.secondary : theme.primary;
    const stats = [
      item.rating != null ? `★ ${item.rating}` : null,
      item.upvotes > 0 ? `▲ ${item.upvotes}` : null,
    ]
      .filter((part): part is string => !!part)
      .join(' · ');
    return (
      <NeonSurface tint={badgeTint} style={styles.reviewCard}>
        <PressableScale
          onPress={() =>
            navigation.navigate('AnimeDetail', {
              id: item.mediaId,
              title: item.mediaTitle || undefined,
            })
          }
          accessibilityLabel={title}
        >
          <View style={styles.reviewHead}>
            <SafeImage uri={item.mediaImage} style={styles.reviewPoster} fallbackLabel={title} />
            <View style={styles.reviewHeadBody}>
              <View style={styles.reviewTop}>
                <View
                  style={[
                    styles.kindBadge,
                    { backgroundColor: `${badgeTint}22`, borderColor: `${badgeTint}66` },
                  ]}
                >
                  <Text style={[styles.kindText, { color: badgeTint }]}>{item.kind.toUpperCase()}</Text>
                </View>
                {!!stats && (
                  <Text style={[styles.reviewStats, { color: theme.textDim }]} numberOfLines={1}>
                    {stats}
                  </Text>
                )}
              </View>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
                {title}
              </Text>
              <Text style={[styles.sub, { color: theme.textDim }]} numberOfLines={1}>
                @{item.user?.username || 'Unknown'}{item.createdAt ? ` · ${timeAgo(item.createdAt)}` : ''}
              </Text>
            </View>
          </View>
          <Text style={[styles.reviewContent, { color: theme.textMuted }]} numberOfLines={4}>
            {cleanText(item.content)}
          </Text>
        </PressableScale>
      </NeonSurface>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AmbientGlow tint={theme.primary} tintAlt="#a855f7" intensity={0.7} />
      <ScreenHeader
        title="Anime Tracker"
        emoji="📺"
        subtitle="Your progress, shared with the community"
      />

      <AnimatedTabBar<TrackerTab>
        tabs={TRACKER_TABS}
        active={tab}
        onChange={setTab}
        tint={theme.primary}
        surface={theme.surface}
        border={theme.border}
        muted={theme.textMuted}
        equal
        contentContainerStyle={{ marginHorizontal: spacing.md, marginVertical: spacing.sm }}
      />

      {tab === 'list' ? (
        <>
          <NeonSurface tint={theme.primary} style={{ marginHorizontal: spacing.md, marginBottom: spacing.sm, padding: spacing.md }}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '900' }}>Your anime journey</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>Track progress, discover new picks, and keep your list clean.</Text>
            <View style={{ flexDirection:'row', gap:8, marginTop: 12 }}>
              {[{label:'Watching',value:watchingCount,tint:'#22d3ee'},{label:'Planned',value:plannedCount,tint:'#f59e0b'},{label:'Done',value:completedCount,tint:'#22c55e'}].map((s)=>(
                <View key={s.label} style={{ flex:1, paddingVertical:10, borderRadius:14, borderWidth:1, borderColor: theme.border, backgroundColor: theme.background, alignItems:'center' }}>
                  <Text style={{ color:s.tint, fontSize:18, fontWeight:'900' }}>{s.value}</Text>
                  <Text style={{ color: theme.textMuted, fontSize:11, fontWeight:'700', marginTop:2 }}>{s.label}</Text>
                </View>
              ))}
            </View>
          </NeonSurface>

          {!signedIn && (
            <TouchableOpacity
              onPress={() => navigation.navigate('Login')}
              style={[styles.signInBanner, { borderColor: theme.border }]}
            >
              <Text style={[styles.signInText, { color: theme.textMuted }]}>
                Sign in to sync your watchlist and share episode progress.
              </Text>
              <Text style={[styles.signInAction, { color: theme.primary }]}>Sign in</Text>
            </TouchableOpacity>
          )}

          {pulse.length > 0 && (
            <NeonSurface tint={colors.primary} style={styles.pulseCard}>
              <Text style={[styles.pulseTitle, { color: theme.text }]}>🔥 Community pulse</Text>
              {pulse.slice(0, 3).map((episode) => (
                <PressableScale
                  key={episode.id}
                  onPress={() =>
                    navigation.navigate('AnimeDetail', { id: episode.mediaId })
                  }
                  style={styles.pulseRow}
                >
                  <Text style={[styles.pulseText, { color: theme.textMuted }]} numberOfLines={1}>
                    <Text style={{ color: theme.primary, fontWeight: '800' }}>
                      @{episode.user?.username || 'Fan'}
                    </Text>{' '}
                    watched EP {episode.episode} · {episode.title || `Anime #${episode.mediaId}`}
                  </Text>
                  <Text style={[styles.pulseTime, { color: theme.textDim }]}>
                    {timeAgo(episode.watchedAt)}
                  </Text>
                </PressableScale>
              ))}
            </NeonSurface>
          )}

          <NeonSurface tint={theme.primary} style={styles.searchWrap}>
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Find an anime to track"
              placeholderTextColor={theme.textDim}
              style={[styles.searchInput, { color: theme.text }]}
              autoCorrect={false}
            />
            {searching && <ActivityIndicator color={colors.primary} size="small" />}
          </NeonSurface>

          {query.trim().length >= 2 ? (
            <FlatList {...LIST_PERF}
              data={suggestions}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
              renderItem={({ item }) => (
                <NeonSurface tint={theme.primary} style={styles.card}>
                  <PressableScale onPress={() => void addSuggestion(item)} style={styles.cardPress}>
                    <SafeImage uri={item.poster} style={styles.poster} fallbackLabel={item.title} />
                    <View style={styles.cardBody}>
                      <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={[styles.sub, { color: theme.textDim }]}>
                        {item.year ? `${item.year} · ` : ''}{item.format || 'Anime'} · Tap to add
                      </Text>
                    </View>
                  </PressableScale>
                </NeonSurface>
              )}
              ListEmptyComponent={
                !searching ? (
                  <View style={styles.empty}>
                    <Text style={styles.emptyIcon}>🔍</Text>
                    <Text style={[styles.emptyTitle, { color: theme.text }]}>No matches yet</Text>
                    <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                      Try the English or Japanese title.
                    </Text>
                  </View>
                ) : null
              }
            />
          ) : (
            <>
              <FlatList {...LIST_PERF}
                horizontal
                data={FILTERS}
                keyExtractor={(item) => item}
                showsHorizontalScrollIndicator={false}
                style={styles.filters}
                contentContainerStyle={{ paddingHorizontal: spacing.md, gap: 8 }}
                renderItem={({ item }) => {
                  const active = filter === item;
                  return (
                    <TouchableOpacity
                      onPress={() => setFilter(item)}
                      style={[
                        styles.filterChip,
                        { borderColor: theme.border },
                        active && { backgroundColor: colors.primary, borderColor: colors.primary },
                      ]}
                    >
                      <Text style={[styles.filterText, { color: active ? '#08090f' : theme.textMuted }]}>
                        {item}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
              <View style={styles.listArea}>
                <FlatList {...LIST_PERF}
                  data={visible}
                  keyExtractor={(item) => String(item.animeId)}
                  contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
                  refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={theme.primary} />
                  }
                  renderItem={renderEntry}
                  ListHeaderComponent={listError ? <ErrorView message={listError} onRetry={() => void load(true)} /> : null}
                  ListEmptyComponent={
                    !loading && !listError ? (
                      <View style={styles.empty}>
                        <Text style={styles.emptyIcon}>📺</Text>
                        <Text style={[styles.emptyTitle, { color: theme.text }]}>Your tracker is empty</Text>
                        <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                          Search above to save an anime. Your list syncs with the community server.
                        </Text>
                      </View>
                    ) : loading ? (
                      <ActivityIndicator color={theme.primary} style={{ marginTop: spacing.xl }} />
                    ) : null
                  }
                />
              </View>
            </>
          )}
        </>
      ) : tab === 'discover' ? (
        <View style={styles.tabArea}>
          <FlatList {...LIST_PERF}
            data={seasonal}
            numColumns={2}
            keyExtractor={(item) => String(item.id)}
            columnWrapperStyle={{ gap: spacing.sm }}
            contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
            refreshControl={
              <RefreshControl
                refreshing={seasonalRefreshing}
                onRefresh={() => void loadSeasonal(true)}
                tintColor={theme.primary}
              />
            }
            renderItem={renderSeasonal}
            ListEmptyComponent={
              seasonalError ? (
                <ErrorView message={seasonalError} onRetry={() => void loadSeasonal(true)} />
              ) : seasonalLoading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={theme.primary} />
                  <Text style={[styles.emptySub, { color: theme.textMuted }]}>Loading seasonal anime…</Text>
                </View>
              ) : (
                <View style={styles.empty}>
                  <Text style={styles.emptyIcon}>✨</Text>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>Nothing airing right now</Text>
                  <Text style={[styles.emptySub, { color: theme.textMuted }]}>Pull down to try again.</Text>
                </View>
              )
            }
          />
        </View>
      ) : (
        <View style={styles.tabArea}>
          <AnimatedTabBar<ReviewSort>
            tabs={REVIEW_SORTS}
            active={reviewSort}
            onChange={setReviewSort}
            tint={theme.primary}
            surface={theme.surface}
            border={theme.border}
            muted={theme.textMuted}
            equal
            contentContainerStyle={{ marginHorizontal: spacing.md, marginBottom: spacing.sm }}
          />
          <FlatList {...LIST_PERF}
            data={reviews}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
            refreshControl={
              <RefreshControl
                refreshing={reviewsRefreshing}
                onRefresh={() => void loadReviews(reviewSort, true)}
                tintColor={theme.primary}
              />
            }
            renderItem={renderReview}
            ListEmptyComponent={
              reviewsError ? (
                <ErrorView message={reviewsError} onRetry={() => void loadReviews(reviewSort, true)} />
              ) : reviewsLoading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={theme.primary} />
                  <Text style={[styles.emptySub, { color: theme.textMuted }]}>Loading reviews…</Text>
                </View>
              ) : (
                <View style={styles.empty}>
                  <Text style={styles.emptyIcon}>💬</Text>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>No reviews yet</Text>
                  <Text style={[styles.emptySub, { color: theme.textMuted }]}>Pull down to try again.</Text>
                </View>
              )
            }
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  signInBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  signInText: { flex: 1, fontSize: fontSize.xs },
  signInAction: { fontSize: fontSize.xs, fontWeight: '900' },
  pulseCard: { marginHorizontal: spacing.md, marginBottom: spacing.sm, padding: spacing.sm },
  pulseTitle: { fontSize: fontSize.sm, fontWeight: '900', marginBottom: 6 },
  pulseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: 5 },
  pulseText: { flex: 1, fontSize: fontSize.xs },
  pulseTime: { fontSize: 11 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    height: 42,
  },
  searchIcon: { fontSize: 15 },
  searchInput: { flex: 1, fontSize: fontSize.sm },
  listArea: { flex: 1 },
  tabArea: { flex: 1 },
  filters: { marginTop: spacing.sm, maxHeight: 42, flexGrow: 0 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: borderRadius.full, borderWidth: 1 },
  filterText: { fontSize: fontSize.xs, fontWeight: '800' },
  card: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardPress: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  poster: { width: 58, height: 82, borderRadius: borderRadius.sm },
  cardBody: { flex: 1, justifyContent: 'center' },
  title: { fontSize: fontSize.sm, fontWeight: '800' },
  sub: { fontSize: fontSize.xs, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.sm },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: borderRadius.full, borderWidth: 1 },
  chipText: { fontSize: 12, fontWeight: '800' },
  delete: { fontSize: 14, fontWeight: '800', paddingHorizontal: 4 },
  empty: { alignItems: 'center', marginTop: spacing.xxl, paddingHorizontal: spacing.lg },
  emptyIcon: { fontSize: 38, marginBottom: spacing.sm },
  emptyTitle: { fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: fontSize.xs, textAlign: 'center', marginTop: 6 },
  loadingBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl, gap: spacing.sm },
  discoverCard: {
    flex: 1,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  discoverPoster: { width: '100%', height: 150, borderRadius: borderRadius.sm },
  discoverTitle: { fontSize: fontSize.sm, fontWeight: '800', marginTop: 6, lineHeight: 18 },
  discoverMeta: { fontSize: fontSize.xs, marginTop: 3 },
  trackButton: { marginTop: spacing.sm, paddingVertical: 7, borderRadius: borderRadius.full, alignItems: 'center' },
  trackText: { fontSize: fontSize.xs, fontWeight: '800' },
  reviewCard: { padding: spacing.sm, marginBottom: spacing.sm },
  reviewHead: { flexDirection: 'row', gap: spacing.sm },
  reviewPoster: { width: 52, height: 74, borderRadius: borderRadius.sm },
  reviewHeadBody: { flex: 1 },
  reviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  kindBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: borderRadius.full, borderWidth: 1 },
  kindText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  reviewStats: { fontSize: fontSize.xs },
  reviewContent: { fontSize: fontSize.xs, marginTop: spacing.sm, lineHeight: 17 },
});
