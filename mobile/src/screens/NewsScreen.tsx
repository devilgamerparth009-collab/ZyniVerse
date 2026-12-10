import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Modal,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { api } from '../services/api';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { NewsItem } from '../types';
import ScreenHeader from '../components/ScreenHeader';
import FadeInView from '../components/FadeInView';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import PressableScale from '../components/PressableScale';
import ErrorView from '../components/ErrorView';
import { spacing, fontSize, borderRadius } from '../theme';
import { timeAgo, truncate } from '../utils/helpers';

const FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'trending', label: '🔥 Trending' },
  { key: 'airing', label: '📺 Airing' },
  { key: 'community', label: '💬 Community' },
  { key: 'news', label: '📰 News' },
];

const NEWS_CACHE_TTL = 3 * 60_000;
type NewsBundle = { items: NewsItem[] };

export default function NewsScreen() {
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const tint = isLaunch ? '#22d3ee' : colors.primary;

  const [filter, setFilter] = useState('all');
  const cacheKey = `news:${filter}:v1`;
  const cached = useRef(getScreenCache<NewsBundle>(cacheKey, NEWS_CACHE_TTL)).current;
  const [items, setItems] = useState<NewsItem[]>(cached?.items ?? []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<NewsItem | null>(null);

  const fetchNews = useCallback(async (): Promise<NewsBundle> => {
    const data = await api.fun.news(filter, 'all');
    return { items: data || [] };
  }, [filter]);

  const loadCached = useCachedLoader<NewsBundle>(cacheKey, fetchNews, NEWS_CACHE_TTL);

  const load = useCallback(
    async (force = false) => {
      setError(null);
      try {
        const { data } = await loadCached(force);
        setItems(data.items);
      } catch {
        setError('Could not load the news feed.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadCached]
  );

  useEffect(() => {
    if (!getScreenCache<NewsBundle>(cacheKey, NEWS_CACHE_TTL)) setLoading(true);
    void load();
  }, [cacheKey, load]);

  // Auto refresh (keeps feed updated without manual reopen).
  useFocusEffect(
    useCallback(() => {
      void load(true);
      const t = setInterval(() => { void load(true); }, 60000);
      return () => clearInterval(t);
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    void load(true);
  };

  const open = (item: NewsItem) => {
    setSelected(item);
  };

  const openSource = async (url?: string) => {
    if (!url) return;
    try {
      const safe = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      await Linking.openURL(safe);
    } catch {}
  };

  const hero = items[0];
  const rest = items.slice(1);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={tint} tintAlt="#a855f7" intensity={0.7} />
      <ScreenHeader title="Anime News" emoji="📰" subtitle="Fresh from the ZyniVerse feed" accent={tint} />

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} />}
      >
        {/* Filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? tint : colors.surface,
                    borderColor: active ? tint : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? '#08090f' : colors.textMuted, fontWeight: active ? '900' : '600' },
                  ]}
                >
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={tint} size="large" />
          </View>
        ) : error ? (
          <ErrorView message={error} onRetry={() => void load(true)} />
        ) : items.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyEmoji}>📭</Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Nothing here yet. Try another filter or pull to refresh.
            </Text>
          </View>
        ) : (
          <View style={{ paddingHorizontal: spacing.md }}>
            {/* Hero story */}
            {hero && (
              <FadeInView delay={20}>
                <PressableScale onPress={() => open(hero)}>
                  <NeonSurface tint={tint} active style={[styles.heroCard, { borderColor: colors.border }]}>
                    {hero.image ? (
                      <Image source={{ uri: hero.image }} style={styles.heroImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.heroImage, styles.heroFallback, { backgroundColor: `${tint}22` }]}>
                        <Text style={{ fontSize: 44 }}>📰</Text>
                      </View>
                    )}
                    <View style={styles.heroBody}>
                      <View style={[styles.sourceTag, { backgroundColor: `${tint}1f` }]}>
                        <Text style={[styles.sourceText, { color: tint }]}>
                          ZYNIVERSE
                        </Text>
                      </View>
                      <Text style={[styles.heroTitle, { color: colors.text }]} numberOfLines={3}>
                        {hero.title}
                      </Text>
                      <Text style={[styles.heroSummary, { color: colors.textMuted }]} numberOfLines={3}>
                        {truncate(hero.summary || '', 180)}
                      </Text>
                      <Text style={[styles.time, { color: colors.textDim }]}>
                        {timeAgo(hero.publishedAt)} · tap to read
                      </Text>
                    </View>
                  </NeonSurface>
                </PressableScale>
              </FadeInView>
            )}

            {/* Rest */}
            {rest.map((n, i) => (
              <FadeInView key={n.id || `${i}`} delay={60 + Math.min(i * 40, 400)} offset={10}>
                <PressableScale onPress={() => open(n)}>
                  <NeonSurface tint={tint} style={[styles.row, { borderBottomColor: colors.border }]}>
                    {n.image ? (
                      <Image source={{ uri: n.image }} style={styles.thumb} />
                    ) : (
                      <View style={[styles.thumb, styles.heroFallback, { backgroundColor: `${tint}18` }]}>
                        <Text style={{ fontSize: 20 }}>📰</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>
                        {n.title}
                      </Text>
                      <Text style={[styles.rowSummary, { color: colors.textMuted }]} numberOfLines={2}>
                        {truncate(n.summary || '', 110)}
                      </Text>
                      <Text style={[styles.time, { color: colors.textDim }]}>
                        {timeAgo(n.publishedAt)}
                      </Text>
                    </View>
                  </NeonSurface>
                </PressableScale>
              </FadeInView>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.modalWrap}>
          <PressableScale onPress={() => setSelected(null)} style={styles.modalBackdrop} scaleTo={1}>
            <View style={{ flex: 1 }} />
          </PressableScale>
          <View style={[styles.modalSheet, { backgroundColor: colors.surface, borderColor: colors.border }]}> 
            <View style={[styles.modalHandle, { backgroundColor: colors.border }]} />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
              {selected?.image ? <Image source={{ uri: selected.image }} style={styles.modalImage} resizeMode="cover" /> : null}
              <View style={{ padding: spacing.md }}>
                <View style={[styles.sourceTag, { backgroundColor: `${tint}1f` }]}> 
                  <Text style={[styles.sourceText, { color: tint }]}>{selected?.source || 'ZYNIVERSE'}</Text>
                </View>
                <Text style={[styles.heroTitle, { color: colors.text }]}>{selected?.title}</Text>
                <Text style={[styles.time, { color: colors.textDim }]}>{timeAgo(selected?.publishedAt)}</Text>
                <Text style={[styles.modalBody, { color: colors.textMuted }]}>{selected?.summary || 'No details available.'}</Text>
                {!!selected?.tags?.length && (
                  <View style={styles.tagRow}>
                    {selected.tags.slice(0, 8).map((tag) => (
                      <View key={tag} style={[styles.tagChip, { borderColor: `${tint}44`, backgroundColor: `${tint}12` }]}> 
                        <Text style={[styles.tagText, { color: tint }]}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.md }}>
                  {!!selected?.url && (
                    <PressableScale onPress={() => void openSource(selected.url)} style={[styles.modalBtn, { backgroundColor: tint }]}> 
                      <Text style={styles.modalBtnText}>Open source</Text>
                    </PressableScale>
                  )}
                  <PressableScale onPress={() => setSelected(null)} style={[styles.modalBtn, { backgroundColor: colors.surfaceLight, borderWidth: 1, borderColor: colors.border }]}> 
                    <Text style={[styles.modalBtnText, { color: colors.text }]}>Close</Text>
                  </PressableScale>
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: 13,
    paddingVertical: 7,
    marginRight: spacing.sm,
  },
  filterText: {
    fontSize: 12,
  },
  center: {
    paddingVertical: spacing.xxl,
    alignItems: 'center',
  },
  emptyEmoji: {
    fontSize: 46,
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontSize: fontSize.sm,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    lineHeight: 20,
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  heroImage: {
    width: '100%',
    height: 190,
  },
  heroFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBody: {
    padding: spacing.md,
  },
  sourceTag: {
    alignSelf: 'flex-start',
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: spacing.sm,
  },
  sourceText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: fontSize.lg,
    fontWeight: '900',
    lineHeight: 24,
  },
  heroSummary: {
    fontSize: fontSize.xs,
    lineHeight: 18,
    marginTop: 6,
  },
  time: {
    fontSize: 12,
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: {
    width: 78,
    height: 78,
    borderRadius: borderRadius.md,
    marginRight: spacing.sm,
  },
  rowTitle: {
    fontSize: fontSize.sm,
    fontWeight: '700',
    lineHeight: 19,
  },
  rowSummary: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  modalWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject },
  modalSheet: { maxHeight: '88%', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, overflow: 'hidden' },
  modalHandle: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 6 },
  modalImage: { width: '100%', height: 220, backgroundColor: '#111' },
  modalBody: { fontSize: fontSize.sm, lineHeight: 22, marginTop: 12 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tagChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1 },
  tagText: { fontSize: 11, fontWeight: '700' },
  modalBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  modalBtnText: { color: '#081018', fontWeight: '800', fontSize: 12 },
});
