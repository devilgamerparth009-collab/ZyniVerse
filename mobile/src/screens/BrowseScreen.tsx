import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { LIST_PERF } from '../utils/listPerf';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, spacing, fontSize, borderRadius } from '../theme';
import { useTheme } from '../hooks/useTheme';
import { api } from '../services/api';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { Anime, MediaPage } from '../types';
import AnimeCard, { GRID_CARD_WIDTH } from '../components/AnimeCard';
import ErrorView from '../components/ErrorView';
import LoadingSpinner from '../components/LoadingSpinner';
import FadeInView from '../components/FadeInView';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';

type SortKey = 'POPULARITY_DESC' | 'SCORE_DESC' | 'START_DATE_DESC';

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'POPULARITY_DESC', label: 'Popular' },
  { key: 'SCORE_DESC', label: 'Top Rated' },
  { key: 'START_DATE_DESC', label: 'Newest' },
];

const BROWSE_CACHE_TTL = 3 * 60_000;

export default function BrowseScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const primaryAccent = isLaunch ? '#22d3ee' : colors.primary;

  const mode: string | undefined = route.params?.mode;
  const genre: string | undefined = route.params?.genre;
  const initialSearch: string | undefined = route.params?.search;
  const heading: string = route.params?.title || genre || initialSearch || 'Browse';

  const isPaged = mode === 'upcoming' || !!genre || !!initialSearch;
  const [sort, setSort] = useState<SortKey>(
    mode === 'top-rated' ? 'SCORE_DESC' : mode === 'upcoming' ? 'START_DATE_DESC' : 'POPULARITY_DESC'
  );

  const cacheKey = `browse:${mode || ''}:${genre || ''}:${initialSearch || ''}:${sort}:v1`;
  const cached = useRef(getScreenCache<MediaPage>(cacheKey, BROWSE_CACHE_TTL)).current;
  const [items, setItems] = useState<Anime[]>(cached?.media ?? []);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(!!cached?.pageInfo?.hasNextPage);
  const [loading, setLoading] = useState(!cached);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (targetPage: number): Promise<MediaPage> => {
      if (mode === 'upcoming') return api.upcoming.get(targetPage, 30);
      if (mode === 'seasonal') {
        const media = await api.seasonal.get(50);
        return { pageInfo: { hasNextPage: false, total: media.length }, media };
      }
      if (mode === 'trending') {
        const media = await api.trending.get(50);
        return { pageInfo: { hasNextPage: false, total: media.length }, media };
      }
      if (mode === 'popular') {
        const media = await api.popular.get(50);
        return { pageInfo: { hasNextPage: false, total: media.length }, media };
      }
      if (mode === 'top-rated') {
        const media = await api.topRated.get(50);
        return { pageInfo: { hasNextPage: false, total: media.length }, media };
      }
      return api.browse({
        page: targetPage,
        perPage: 30,
        genre,
        search: initialSearch,
        sort,
      });
    },
    [mode, genre, initialSearch, sort]
  );

  const fetchFirstPage = useCallback(() => fetchPage(1), [fetchPage]);
  const loadFirstPage = useCachedLoader<MediaPage>(cacheKey, fetchFirstPage, BROWSE_CACHE_TTL);

  const load = useCallback(
    async (targetPage: number, replace: boolean, force = false) => {
      try {
        setError(null);
        const result =
          targetPage === 1 && replace
            ? (await loadFirstPage(force)).data
            : await fetchPage(targetPage);
        setItems((prev) => (replace ? result.media : [...prev, ...result.media]));
        setHasNext(!!result.pageInfo?.hasNextPage);
        setPage(targetPage);
      } catch (e: any) {
        setError(e?.message || 'Could not load anime');
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [fetchPage, loadFirstPage]
  );

  useEffect(() => {
    if (!getScreenCache<MediaPage>(cacheKey, BROWSE_CACHE_TTL)) {
      setLoading(true);
      setItems([]);
    }
    void load(1, true);
  }, [cacheKey, load]);

  const onRefresh = () => {
    setRefreshing(true);
    void load(1, true, true);
  };

  const onEndReached = () => {
    if (!isPaged || !hasNext || loadingMore || loading) return;
    setLoadingMore(true);
    load(page + 1, false);
  };

  const showSort = isPaged && !mode?.includes('upcoming');

  const header = useMemo(
    () => (
      <View>
        {showSort && (
          <View style={styles.sortRow}>
            {SORT_OPTIONS.map((opt) => {
              const active = sort === opt.key;
              return (
                <NeonSurface key={opt.key} tint={primaryAccent} active={active} style={styles.sortChipPanel}>
                  <TouchableOpacity style={styles.sortChip} onPress={() => setSort(opt.key)}>
                    <Text style={[styles.sortText, active && styles.sortTextActive]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                </NeonSurface>
              );
            })}
          </View>
        )}
        {mode === 'seasonal' && (
          <Text style={styles.hint}>Most popular anime airing this season</Text>
        )}
        {mode === 'upcoming' && (
          <Text style={styles.hint}>Highly anticipated anime yet to air</Text>
        )}
      </View>
    ),
    [showSort, sort, mode, primaryAccent]
  );

  if (loading) return <LoadingSpinner fullScreen />;

  if (error && items.length === 0) {
    return <ErrorView message={error} onRetry={() => void load(1, true, true)} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={colors.primary || '#22d3ee'} tintAlt="#a855f7" intensity={0.7} />
      <FlatList {...LIST_PERF}
      data={items}
      keyExtractor={(item) => String(item.id)}
      numColumns={2}
      columnWrapperStyle={styles.column}
      style={[styles.container, { backgroundColor: 'transparent' }]}
      contentContainerStyle={{
        paddingHorizontal: spacing.md,
        paddingTop: spacing.sm,
        paddingBottom: insets.bottom + spacing.xxl,
      }}
      ListHeaderComponent={
        <FadeInView>
          <NeonSurface tint={primaryAccent} active style={styles.heroPanel}>
            <Text style={styles.heading}>{heading}</Text>
            {header}
          </NeonSurface>
        </FadeInView>
      }
      renderItem={({ item, index }) => (
        <FadeInView delay={Math.min((index % 6) * 45, 270)} offset={18}>
          <AnimeCard anime={item} width={GRID_CARD_WIDTH} />
        </FadeInView>
      )}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator style={{ marginVertical: spacing.md }} color={colors.primary} />
        ) : null
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>🔍</Text>
          <Text style={styles.emptyText}>No anime found here yet</Text>
          <TouchableOpacity
            style={styles.emptyButton}
            onPress={() => navigation.navigate('Recommendations')}
          >
            <Text style={styles.emptyButtonText}>Browse Recommendations</Text>
          </TouchableOpacity>
        </View>
      }
      />
    </View>
  );
}

const styles = themed(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  heading: {
    color: colors.text,
    fontSize: fontSize.xl,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  hint: {
    color: colors.textDim,
    fontSize: fontSize.xs,
    marginBottom: spacing.sm,
  },
  sortRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  heroPanel: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  sortChipPanel: {
    flexShrink: 0,
  },
  sortChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  sortText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  sortTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  column: {
    gap: spacing.md,
  },
  empty: {
    alignItems: 'center',
    paddingTop: spacing.xxl * 2,
    paddingHorizontal: spacing.lg,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: spacing.md,
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: fontSize.md,
    marginBottom: spacing.lg,
  },
  emptyButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: borderRadius.md,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: fontSize.sm,
  },
}));
