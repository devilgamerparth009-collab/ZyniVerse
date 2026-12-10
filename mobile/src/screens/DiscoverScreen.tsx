import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import SafeImage from '../components/SafeImage';
import FadeInView from '../components/FadeInView';
import ErrorView from '../components/ErrorView';
import LoadingSpinner from '../components/LoadingSpinner';
import PressableScale from '../components/PressableScale';
import AdBanner from '../components/AdBanner';
import { useTheme } from '../hooks/useTheme';
import { colors, borderRadius, fontSize, spacing, themed } from '../theme';
import { alpha, neon, panel } from '../theme/cinematic';
import {
  loadDiscover,
  localCollectionForMode,
  modeHasAdd,
  modeMeta,
  type DiscoverItem,
  type DiscoverResult,
} from '../services/discoverData';
import { putLocalRecord, removeLocalRecord } from '../services/localRepo';
import { clearScreenCache, getScreenCache, setScreenCache } from '../utils/screenCache';
import { LIST_PERF } from '../utils/listPerf';
import type { DiscoverMode } from '../types';

const CHIP_MODES = new Set<DiscoverMode>(['genres', 'tags', 'a-z']);
const DISCOVER_CACHE_TTL = 3 * 60_000;

function placeholderFor(mode: DiscoverMode): string {
  if (mode === 'watch-order') return 'Search an anime to build its watch order';
  if (mode === 'compare') return 'Title A | Title B';
  if (mode === 'semantic') return 'Describe the kind of anime you want';
  if (mode === 'characters' || mode === 'staff' || mode === 'studios') return 'Search anime, characters, or staff';
  return 'Search this screen';
}

export default function DiscoverScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const initialMode: DiscoverMode = route.params?.mode || 'genres';
  const [mode, setMode] = useState<DiscoverMode>(initialMode);
  const [input, setInput] = useState(String(route.params?.query || ''));
  const [query, setQuery] = useState(String(route.params?.query || ''));
  const [letter, setLetter] = useState<string | undefined>(route.params?.letter);
  const [tag, setTag] = useState<string | undefined>(route.params?.tag);
  const [mediaId, setMediaId] = useState<number | undefined>(route.params?.id);
  const [data, setData] = useState<DiscoverResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    const nextMode: DiscoverMode = route.params?.mode || 'genres';
    const nextQuery = String(route.params?.query || '');
    setMode(nextMode);
    setInput(nextQuery);
    setQuery(nextQuery);
    setLetter(route.params?.letter);
    setTag(route.params?.tag);
    setMediaId(route.params?.id);
    setData(null);
  }, [route.params]);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 350);
    return () => clearTimeout(timer);
  }, [input]);

  const cacheKey = useMemo(
    () => `discover:${mode}:${query}:${letter || ''}:${tag || ''}:${mediaId || ''}`,
    [mode, query, letter, tag, mediaId]
  );

  const load = useCallback(
    async (force = false) => {
      if (!force) {
        const cached = getScreenCache<DiscoverResult>(cacheKey, DISCOVER_CACHE_TTL);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }
      }
      try {
        setError(null);
        const result = await loadDiscover(mode, { query, letter, tag, id: mediaId });
        setData(result);
        setScreenCache(cacheKey, result);
      } catch (e: any) {
        setError(e?.message || 'Could not load this screen');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cacheKey, mode, query, letter, tag, mediaId]
  );

  useEffect(() => {
    // A fresh snapshot paints immediately; only show a skeleton when we truly
    // have nothing to render.
    if (!getScreenCache<DiscoverResult>(cacheKey, DISCOVER_CACHE_TTL)) setLoading(true);
    void load();
  }, [cacheKey, load]);

  const meta = useMemo(() => modeMeta(mode), [mode]);
  const isChips = CHIP_MODES.has(mode) && !letter;
  const canAdd = modeHasAdd(mode);
  const collection = localCollectionForMode(mode);
  const singleColumn = mode === 'random' || mode === 'watch-order' || mode === 'compare';

  const openItem = useCallback(
    async (item: DiscoverItem) => {
      const route = item.meta?.route as string | undefined;
      if (route) {
        navigation.navigate(route);
        return;
      }
      const targetMode = item.meta?.targetMode as DiscoverMode | undefined;
      if (targetMode) {
        setMode(targetMode);
        setInput('');
        setQuery('');
        setLetter(undefined);
        setTag(undefined);
        setMediaId(undefined);
        return;
      }
      if (item.meta?.genre) {
        navigation.navigate('Browse', { genre: item.meta.genre, title: item.title });
        return;
      }
      if (item.meta?.tag) {
        setTag(String(item.meta.tag));
        setMode('tag-media');
        setInput('');
        setQuery('');
        return;
      }
      if (item.meta?.letter) {
        setLetter(String(item.meta.letter));
        setQuery('');
        setInput('');
        return;
      }
      if (item.meta?.animeId) {
        navigation.navigate('AnimeDetail', { id: Number(item.meta.animeId), title: item.title });
        return;
      }
      if (item.kind === 'anime' && item.meta?.id) {
        navigation.navigate('AnimeDetail', { id: Number(item.meta.id), title: item.title });
        return;
      }
      if (item.kind === 'manga') {
        navigation.navigate('Manga');
        return;
      }
      if (item.kind === 'local') {
        Alert.alert(item.title, item.subtitle || 'Saved on this device', [
          { text: 'Close', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              const recordId = item.meta?.recordId;
              const recordCollection = item.meta?.collection;
              if (!recordId || !recordCollection) return;
              await removeLocalRecord(recordCollection, recordId);
              clearScreenCache('local-data');
              load(true);
            },
          },
        ]);
        return;
      }
      Alert.alert(item.title, item.subtitle || meta.subtitle);
    },
    [load, meta.subtitle, navigation]
  );

  const saveDraft = useCallback(async () => {
    const title = draft.trim();
    if (!title || !collection) return;
    setDraft('');
    await putLocalRecord(collection, { title, body: '', mode });
    clearScreenCache('local-data');
    await load(true);
  }, [collection, draft, load, mode]);

  const renderCard = (item: DiscoverItem, index: number) => {
    const showImage = !isChips && !!item.image && item.kind !== 'info';
    return (
      <FadeInView delay={Math.min((index % 8) * 28, 220)} offset={12} from="left">
        <PressableScale
          accessibilityLabel={item.title}
          onPress={() => void openItem(item)}
          style={styles.cardWrap}
        >
          <NeonSurface tint={colors.primary} style={[styles.card, isChips && styles.chipCard]}>
            {!isChips ? (
              <View
                pointerEvents="none"
                style={[styles.cardInkSlash, { backgroundColor: alpha(colors.primary, 0.65) }]}
              />
            ) : null}
            {showImage ? (
              <SafeImage
                uri={item.image}
                fallbackLabel={item.title}
                style={[styles.image, { backgroundColor: colors.background }]}
              />
            ) : null}
            <View style={styles.cardBody}>
              <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                {item.title}
              </Text>
              {!!item.subtitle && !isChips ? (
                <Text style={[styles.cardSubtitle, { color: colors.textDim }]} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              ) : null}
              <View style={styles.badgeRow}>
                {!!item.badge ? (
                  <Text style={[styles.badge, { color: colors.primary }]}>{item.badge}</Text>
                ) : null}
                {!!item.score ? (
                  <Text style={[styles.score, { color: colors.success }]}>★ {item.score.toFixed(1)}</Text>
                ) : null}
              </View>
            </View>
          </NeonSurface>
        </PressableScale>
      </FadeInView>
    );
  };

  const quickSections: { label: string; emoji: string; action: () => void }[] = [
    { label: 'Trending', emoji: '🔥', action: () => navigation.navigate('Trending') },
    { label: 'Popular', emoji: '⭐', action: () => navigation.navigate('Browse', { sort: 'POPULARITY_DESC', title: 'Popular Anime' }) },
    { label: 'Top Rated', emoji: '🏆', action: () => navigation.navigate('Browse', { sort: 'SCORE_DESC', title: 'Top Rated' }) },
    { label: 'Isekai', emoji: '🌀', action: () => navigation.navigate('Browse', { genre: 'Fantasy', title: 'Isekai / Fantasy' }) },
    { label: 'Romance', emoji: '💗', action: () => navigation.navigate('Browse', { genre: 'Romance', title: 'Romance Anime' }) },
    { label: 'Action', emoji: '⚔️', action: () => navigation.navigate('Browse', { genre: 'Action', title: 'Action Anime' }) },
    { label: 'Comedy', emoji: '😂', action: () => navigation.navigate('Browse', { genre: 'Comedy', title: 'Comedy Anime' }) },
    { label: 'Random', emoji: '🎲', action: () => { setMode('random'); setInput(''); setQuery(''); setLetter(undefined); setTag(undefined); setMediaId(undefined); } },
  ];

  const header = (
    <FadeInView delay={20} from="left">
      <NeonSurface tint={colors.primary} active style={styles.infoCard}>
        <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(colors.primary, 0.95) }]} />
        <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(colors.primary, 0.8) }]} />
        <Text style={[styles.heading, { color: colors.text }]}>{data?.title || meta.title}</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {data?.subtitle || meta.subtitle}
        </Text>
        {!!data?.note ? (
          <Text style={[styles.note, { color: colors.textDim }]}>{data.note}</Text>
        ) : null}
      </NeonSurface>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionRow}>
        {quickSections.map((sec) => (
          <TouchableOpacity
            key={sec.label}
            onPress={sec.action}
            style={[styles.sectionChip, { borderColor: alpha(colors.primary, 0.35), backgroundColor: alpha(colors.surface, 0.9) }]}
          >
            <Text style={styles.sectionEmoji}>{sec.emoji}</Text>
            <Text style={[styles.sectionLabel, { color: colors.text }]}>{sec.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View
        style={[styles.searchBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          value={input}
          onChangeText={setInput}
          placeholder={placeholderFor(mode)}
          placeholderTextColor={colors.textDim}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {!!input ? (
          <TouchableOpacity onPress={() => { setInput(''); setQuery(''); }} accessibilityLabel="Clear search">
            <Text style={[styles.clear, { color: colors.textMuted }]}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!!letter ? (
        <TouchableOpacity
          style={[styles.backChip, { borderColor: colors.border }]}
          onPress={() => { setLetter(undefined); setQuery(''); setInput(''); }}
        >
          <Text style={[styles.backChipText, { color: colors.primary }]}>← All letters</Text>
        </TouchableOpacity>
      ) : null}
      {mode === 'tag-media' && !!tag ? (
        <TouchableOpacity
          style={[styles.backChip, { borderColor: colors.border }]}
          onPress={() => { setMode('tags'); setTag(undefined); setQuery(''); setInput(''); }}
        >
          <Text style={[styles.backChipText, { color: colors.primary }]}>← All tags</Text>
        </TouchableOpacity>
      ) : null}

      {canAdd && collection ? (
        <NeonSurface tint={colors.primary} style={styles.addBox}>
          <Text style={[styles.addTitle, { color: colors.text }]}>Add a saved entry</Text>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.addInput, { color: colors.text, borderColor: colors.border }]}
              value={draft}
              onChangeText={setDraft}
              placeholder="Title or short note"
              placeholderTextColor={colors.textDim}
              onSubmitEditing={() => void saveDraft()}
            />
            <TouchableOpacity
              style={[styles.addButton, { backgroundColor: colors.primary }]}
              onPress={() => void saveDraft()}
              accessibilityLabel="Save entry"
            >
              <Text style={styles.addButtonText}>Save</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.addHint, { color: colors.textDim }]}>
            Saved on your device.
          </Text>
        </NeonSurface>
      ) : null}
    </FadeInView>
  );

  if (loading && !data) return <LoadingSpinner fullScreen />;
  if (error && !data) return <ErrorView message={error} onRetry={() => load(true)} />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={colors.primary} tintAlt={neon.violet} intensity={0.6} />
      <ScreenHeader
        title={data?.title || meta.title}
        subtitle={meta.subtitle}
        emoji="🧭"
        accent={colors.primary}
      />

      <FlatList<DiscoverItem>
        {...LIST_PERF}
        key={isChips ? 'chips-grid' : singleColumn ? 'single-grid' : 'card-grid'}
        data={data?.items || []}
        keyExtractor={(item, index) => `${item.id}-${index}`}
        numColumns={isChips ? 3 : singleColumn ? 1 : 2}
        columnWrapperStyle={isChips ? styles.chipRow : singleColumn ? undefined : styles.cardRow}
        style={styles.list}
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: insets.bottom + spacing.xxl,
        }}
        ListHeaderComponent={header}
        ListFooterComponent={
          <View style={styles.adFooter}>
            <AdBanner placement="discover-bottom" size="medium" />
          </View>
        }
        renderItem={({ item, index }) => renderCard(item, index)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(true); }} tintColor={colors.primary} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>🔎</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Nothing here yet</Text>
            <Text style={[styles.emptyText, { color: colors.textDim }]}>
              {query ? 'Try a different search.' : 'This native screen has no items right now.'}
            </Text>
          </View>
        }
        initialNumToRender={12}
        windowSize={7}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = themed(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  // Panels wrap their own content so borders never stop short of the card.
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
  cardInkSlash: {
    position: 'absolute',
    top: 10,
    right: 4,
    width: 18,
    height: 1.5,
    borderRadius: 1,
    transform: [{ rotate: `${panel.slash}deg` }],
  },
  list: {
    flex: 1,
  },
  adFooter: {
    paddingBottom: spacing.sm,
  },
  infoCard: {
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  heading: {
    fontSize: fontSize.xl,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  note: {
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
    lineHeight: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  searchIcon: {
    fontSize: 15,
  },
  searchInput: {
    flex: 1,
    fontSize: fontSize.sm,
    paddingVertical: 0,
  },
  clear: {
    fontSize: 14,
    fontWeight: '800',
  },
  backChip: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    marginBottom: spacing.sm,
  },
  backChipText: {
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  addBox: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  addTitle: {
    fontSize: fontSize.sm,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  addRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  addInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    fontSize: fontSize.sm,
  },
  addButton: {
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  addButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: fontSize.sm,
  },
  addHint: {
    fontSize: 12,
    marginTop: spacing.xs,
  },
  sectionRow: { paddingBottom: spacing.sm, gap: 8, paddingRight: spacing.md },
  sectionChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1 },
  sectionEmoji: { fontSize: 13 },
  sectionLabel: { fontSize: 12, fontWeight: '700' },
  cardRow: {
    gap: spacing.md,
  },
  chipRow: {
    gap: spacing.sm,
  },
  cardWrap: {
    flex: 1,
    marginBottom: spacing.md,
  },
  card: {
    flex: 1,
  },
  chipCard: {
    minHeight: 74,
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: 150,
  },
  cardBody: {
    padding: spacing.sm,
    alignSelf: 'stretch',
  },
  cardTitle: {
    fontSize: fontSize.sm,
    fontWeight: '800',
    lineHeight: 18,
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: spacing.xs,
    lineHeight: 16,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  badge: {
    fontSize: 12,
    fontWeight: '900',
  },
  score: {
    fontSize: 12,
    fontWeight: '900',
  },
  empty: {
    alignItems: 'center',
    paddingTop: spacing.xxl,
  },
  emptyIcon: {
    fontSize: 42,
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: fontSize.md,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
}));
