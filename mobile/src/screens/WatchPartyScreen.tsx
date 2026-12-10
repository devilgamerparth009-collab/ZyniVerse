import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Modal,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import GlassPanel from '../components/cinematic/GlassPanel';
import InkHalo from '../components/cinematic/InkHalo';
import NeonButton from '../components/cinematic/NeonButton';
import { api, getCurrentUser } from '../services/api';
import { User, WatchParty, WatchPartySearchResult } from '../types';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import FadeInView from '../components/FadeInView';
import SafeImage from '../components/SafeImage';
import AnimatedTabBar, { type AnimatedTabItem } from '../components/AnimatedTabBar';
import { PartyListSkeleton } from '../components/Skeletons';
import { spacing, borderRadius } from '../theme';
import { alpha, editorial, neon, panel, radius, space } from '../theme/cinematic';
import { timeAgo } from '../utils/helpers';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { useSocialAuth } from '../hooks/useSocialAuth';

const STATUS_META: Record<string, { label: string; color: string }> = {
  waiting: { label: 'WAITING', color: neon.amber },
  live: { label: 'LIVE', color: neon.rose },
  ended: { label: 'ENDED', color: '#64748b' },
};

type PartyTab = 'live' | 'mine';

const PARTY_TABS: AnimatedTabItem<PartyTab>[] = [
  { key: 'live', label: 'Live now' },
  { key: 'mine', label: 'My parties' },
];

const WATCH_PARTY_CACHE_TTL = 45_000;

type WatchPartyBundle = {
  live: WatchParty[];
  mine: WatchParty[];
  user: User | null;
};

function Avatar({
  uri,
  name,
  size = 26,
}: {
  uri?: string | null;
  name?: string | null;
  size?: number;
}) {
  return (
    <SafeImage
      uri={uri}
      fallbackLabel={name || 'Fan'}
      accessibilityLabel={name || 'Fan'}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#2A2230',
      }}
    />
  );
}

export default function WatchPartyScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors, isLaunch, isChristmas } = useTheme();
  const tint = isLaunch ? neon.cyan : isChristmas ? '#7dd3fc' : colors.primary || neon.violet;
  const { signedIn } = useSocialAuth();

  const [tab, setTab] = useState<PartyTab>('live');
  const cacheKey = `watch-party:${signedIn ? 'in' : 'out'}:v1`;
  const cached = useMemo(
    () => getScreenCache<WatchPartyBundle>(cacheKey, WATCH_PARTY_CACHE_TTL),
    [cacheKey]
  );

  const [live, setLive] = useState<WatchParty[]>(cached?.live ?? []);
  const [mine, setMine] = useState<WatchParty[]>(cached?.mine ?? []);
  const [user, setUser] = useState<User | null>(cached?.user ?? null);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WatchPartySearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<WatchPartySearchResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipSearch = useRef(false);

  const fetchBundle = useCallback(async (): Promise<WatchPartyBundle> => {
    const current = await getCurrentUser().catch(() => null);
    const [liveParties, myParties] = await Promise.all([
      api.watchParty.list(),
      current ? api.watchParty.list(true) : Promise.resolve([] as WatchParty[]),
    ]);
    // A waiting room is not "live" yet. It stays visible under My parties for
    // its host/members instead of inflating the public live count.
    return { live: liveParties.filter((p) => p.status === 'live'), mine: myParties, user: current };
  }, []);

  const loadBundle = useCachedLoader<WatchPartyBundle>(
    cacheKey,
    fetchBundle,
    WATCH_PARTY_CACHE_TTL
  );

  const load = useCallback(
    async (force = false) => {
      try {
        setError(null);
        const { data } = await loadBundle(force);
        setLive(data.live);
        setMine(data.mine);
        setUser(data.user);
      } catch (e: any) {
        setError(e?.message || 'Could not load watch parties');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadBundle]
  );

  // Focus fires on first mount too, so there is no duplicate mount fetch. A
  // fresh snapshot returns instantly; only pull-to-refresh forces the network.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onRefresh = () => {
    setRefreshing(true);
    void load(true);
  };

  // Debounced anime search for the create sheet. Selecting a result must not
  // retrigger a search with the selected title behind the chosen card.
  useEffect(() => {
    if (skipSearch.current) {
      skipSearch.current = false;
      return;
    }
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const found = await api.watchParty.search(q);
        setResults(found);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query]);

  const openCreate = useCallback(async () => {
    let current = user;
    if (!current) {
      current = await getCurrentUser().catch(() => null);
      setUser(current);
    }
    if (!current) {
      navigation.navigate('Login');
      return;
    }
    setShowCreate(true);
  }, [navigation, user]);

  const closeCreate = () => {
    setShowCreate(false);
    setQuery('');
    setResults([]);
    setSelected(null);
    setCreateError(null);
    setVideoUrl('');
    setCreating(false);
  };

  const pickLocalVideo = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo/video access to pick a local video.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        quality: 1,
      });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setVideoUrl(result.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Could not pick video', e?.message || 'Please try again.');
    }
  };

  const handleCreate = async () => {
    if (!selected || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const party = await api.watchParty.create({
        mediaId: selected.id,
        mediaTitle: selected.title,
        mediaImage: selected.image || null,
        coverImage: selected.image || null,
        videoUrl: videoUrl.trim() || undefined,
        videoType: videoUrl.trim() ? (/youtube|youtu\.be/i.test(videoUrl) ? 'youtube' : 'external') : undefined,
      });
      closeCreate();
      await load(true);
      navigation.navigate('WatchPartyRoom', { id: party.id });
    } catch (e: any) {
      setCreateError(e?.message || 'Could not start the party');
      setCreating(false);
    }
  };

  const openRoom = useCallback(
    (id: string) => navigation.navigate('WatchPartyRoom', { id }),
    [navigation]
  );

  const list = tab === 'live' ? live : mine;
  const tabsWithCounts = useMemo(
    () =>
      PARTY_TABS.map((item) => ({
        ...item,
        badge: item.key === 'live' ? live.length : mine.length,
      })),
    [live.length, mine.length]
  );

  const headerRight = useMemo(
    () => (
      <PressableScale
        onPress={() => void openCreate()}
        scaleTo={0.92}
        accessibilityLabel="Start a watch party"
        style={[styles.newBtn, { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.48) }]}
      >
        <Text style={[styles.newBtnText, { color: tint }]}>＋ New</Text>
      </PressableScale>
    ),
    [openCreate, tint]
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={tint} tintAlt={neon.magenta} intensity={0.8} />
      <ScreenHeader
        title="Watch Party"
        subtitle="Synced episodes · one room · everyone together"
        emoji="◉"
        accent={tint}
        right={headerRight}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={tint} />
        }
      >
        <AnimatedTabBar<PartyTab>
          tabs={tabsWithCounts}
          active={tab}
          onChange={setTab}
          tint={tint}
          surface={colors.surface}
          border={colors.border}
          muted={colors.textMuted}
          equal
          contentContainerStyle={{ paddingHorizontal: spacing.md, marginTop: spacing.md }}
        />

        <FadeInView delay={40}>
          <GlassPanel tint={tint} active depth={2} style={styles.hero}>
            <InkHalo
              size={140}
              tint={tint}
              tintAlt={neon.magenta}
              duration={24000}
              style={[styles.halo, { opacity: 0.35 }]}
            />
            <View style={styles.heroCopy}>
              <Text style={[styles.kicker, { color: tint }]}>TOGETHER, IN SYNC</Text>
              <Text style={[styles.heroTitle, { color: colors.text }]}>
                {user ? 'Your crew, one timeline' : 'Watch together, anywhere'}
              </Text>
              <Text style={[styles.heroSub, { color: colors.textMuted }]}>
                Pick an anime, open a room, and keep the episode, chat and reactions in one place.
              </Text>
              <NeonButton
                label={user ? 'Start a watch party' : 'Sign in to host'}
                tint={tint}
                onPress={() => void openCreate()}
              />
            </View>
          </GlassPanel>
        </FadeInView>

        {loading ? (
          <PartyListSkeleton />
        ) : error ? (
          <FadeInView delay={60}>
            <GlassPanel tint={neon.rose} style={styles.statePanel}>
              <Text style={styles.stateIcon}>📡</Text>
              <Text style={[styles.stateTitle, { color: colors.text }]}>Rooms unavailable</Text>
              <Text style={[styles.stateText, { color: colors.textMuted }]}>{error}</Text>
              <NeonButton label="Try again" tint={tint} onPress={() => void load(true)} />
            </GlassPanel>
          </FadeInView>
        ) : list.length === 0 ? (
          <FadeInView delay={60}>
            <GlassPanel tint={tint} style={styles.statePanel}>
              <Text style={styles.stateIcon}>🍿</Text>
              <Text style={[styles.stateTitle, { color: colors.text }]}>
                {tab === 'live' ? 'No parties running' : 'No parties joined yet'}
              </Text>
              <Text style={[styles.stateText, { color: colors.textMuted }]}>
                {tab === 'live'
                  ? 'Be the first to start one — it takes two taps.'
                  : 'Create a room or join a live one from the other tab.'}
              </Text>
              <NeonButton label="Start a party" tint={tint} onPress={() => void openCreate()} />
            </GlassPanel>
          </FadeInView>
        ) : (
          <View style={styles.list}>
            {list.map((party, i) => {
              const status = STATUS_META[party.status] || STATUS_META.waiting;
              const cover = party.coverImage || party.mediaImage;
              return (
                <FadeInView key={party.id} delay={Math.min(i, 8) * 55} offset={12}>
                  <GlassPanel tint={status.color} style={styles.card}>
                    <View style={styles.cardRow}>
                      <PressableScale
                        onPress={() => openRoom(party.id)}
                        scaleTo={0.985}
                        accessibilityLabel={`Open ${party.mediaTitle}`}
                        style={styles.openArea}
                      >
                        <View style={styles.coverWrap}>
                          <SafeImage
                            uri={cover}
                            fallbackLabel={party.mediaTitle}
                            style={styles.cover}
                            accessibilityLabel={party.mediaTitle}
                          />
                          <View style={[styles.statusPill, { backgroundColor: status.color }]}>
                            <Text style={styles.statusText}>{status.label}</Text>
                          </View>
                        </View>

                        <View style={styles.cardBody}>
                          <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                            {party.mediaTitle}
                          </Text>
                          <Text style={[styles.cardMeta, { color: colors.textMuted }]} numberOfLines={1}>
                            Episode {party.episode} · {party.members?.length || 1} watching
                          </Text>
                          <View style={styles.hostRow}>
                            <Avatar uri={party.host?.avatar} name={party.host?.username} size={22} />
                            <Text style={[styles.hostName, { color: colors.textDim }]} numberOfLines={1}>
                              {party.host?.username || 'Host'}
                            </Text>
                            <Text style={[styles.dot, { color: colors.textDim }]}>•</Text>
                            <Text style={[styles.hostName, { color: colors.textDim }]}>
                              {timeAgo(party.createdAt)}
                            </Text>
                          </View>
                          <View style={styles.memberRow}>
                            {(party.members || []).slice(0, 5).map((m) => (
                              <View key={m.id} style={[styles.memberAvatar, { borderColor: colors.surface }]}>
                                <Avatar uri={m.user?.avatar} name={m.user?.username} size={24} />
                              </View>
                            ))}
                            {(party.members?.length || 0) > 5 && (
                              <Text style={[styles.moreMembers, { color: colors.textDim }]}>
                                +{(party.members?.length || 0) - 5}
                              </Text>
                            )}
                          </View>
                        </View>
                      </PressableScale>

                      <PressableScale
                        onPress={() => openRoom(party.id)}
                        scaleTo={0.92}
                        accessibilityLabel={`Join ${party.mediaTitle}`}
                        style={[styles.joinBtn, { backgroundColor: alpha(tint, 0.14), borderColor: alpha(tint, 0.55) }]}
                      >
                        <Text style={[styles.joinText, { color: tint }]}>Join</Text>
                      </PressableScale>
                    </View>
                  </GlassPanel>
                </FadeInView>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Modal visible={showCreate} animationType="slide" transparent onRequestClose={closeCreate}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalWrap}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={closeCreate} />
          <GlassPanel tint={tint} depth={2} style={styles.sheet}>
            <View style={[styles.grabber, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>Start a watch party</Text>
            <Text style={[styles.sheetSub, { color: colors.textMuted }]}>
              Search an anime, pick it, then invite your friends.
            </Text>

            <View style={[styles.searchWrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={{ color: colors.textDim }}>⌕</Text>
              <TextInput
                value={query}
                onChangeText={(t) => {
                  setQuery(t);
                  setSelected(null);
                }}
                placeholder="Search anime..."
                placeholderTextColor={colors.textDim}
                style={[styles.searchInput, { color: colors.text }]}
                autoCapitalize="none"
              />
              {searching && <ActivityIndicator size="small" color={tint} />}
            </View>

            {selected ? (
              <GlassPanel tint={tint} active style={styles.selectedCard}>
                <SafeImage
                  uri={selected.image}
                  fallbackLabel={selected.title}
                  style={styles.selectedImage}
                  accessibilityLabel={selected.title}
                />
                <View style={styles.selectedCopy}>
                  <Text style={[styles.selectedTitle, { color: colors.text }]} numberOfLines={2}>
                    {selected.title}
                  </Text>
                  <Text style={[styles.selectedMeta, { color: colors.textMuted }]}>
                    {[selected.episodes ? `${selected.episodes} eps` : null, selected.year, selected.status]
                      .filter(Boolean)
                      .join(' • ') || 'Anime'}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setSelected(null)} hitSlop={10}>
                  <Text style={{ color: colors.textDim, fontSize: 16 }}>✕</Text>
                </TouchableOpacity>
              </GlassPanel>
            ) : results.length > 0 ? (
              <ScrollView style={styles.resultList} keyboardShouldPersistTaps="handled">
                {results.map((r) => (
                  <PressableScale
                    key={r.id}
                    onPress={() => {
                      skipSearch.current = true;
                      setSelected(r);
                      setQuery(r.title);
                      setResults([]);
                    }}
                    scaleTo={0.985}
                    style={[styles.resultRow, { borderColor: colors.border }]}
                  >
                    <SafeImage
                      uri={r.image}
                      fallbackLabel={r.title}
                      style={styles.resultImage}
                      accessibilityLabel={r.title}
                    />
                    <View style={styles.selectedCopy}>
                      <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={1}>
                        {r.title}
                      </Text>
                      <Text style={[styles.resultMeta, { color: colors.textDim }]}>
                        {[r.episodes ? `${r.episodes} eps` : null, r.year, r.status]
                          .filter(Boolean)
                          .join(' • ')}
                      </Text>
                    </View>
                    <Text style={{ color: tint, fontWeight: '900' }}>›</Text>
                  </PressableScale>
                ))}
              </ScrollView>
            ) : query.trim().length >= 2 && !searching ? (
              <Text style={[styles.noResults, { color: colors.textDim }]}>
                No anime matched “{query.trim()}”.
              </Text>
            ) : null}

            <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 14 }]}>Video link (optional)</Text>
            <TextInput
              value={videoUrl}
              onChangeText={setVideoUrl}
              placeholder="YouTube / MP4 / HLS link (or pick local)"
              placeholderTextColor={colors.textDim}
              style={[styles.searchInput, { color: colors.text, marginTop: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.background }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <PressableScale onPress={() => void pickLocalVideo()} scaleTo={0.97} style={{ alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: alpha(tint,0.4) }}>
              <Text style={{ color: tint, fontWeight: '700', fontSize: 12 }}>Pick local video</Text>
            </PressableScale>
            <Text style={{ color: colors.textDim, fontSize: 11, marginTop: 6 }}>Local file plays on your device. For everyone to watch together, use a shared https/YouTube link.</Text>

            {!!createError && (
              <Text style={[styles.errorText, { color: colors.error }]}>{createError}</Text>
            )}

            <PressableScale
              disabled={!selected || creating}
              onPress={() => void handleCreate()}
              scaleTo={0.98}
              style={[
                styles.createBtn,
                {
                  backgroundColor: selected ? tint : colors.surfaceLight,
                  borderColor: selected ? alpha(tint, 0.7) : colors.border,
                  opacity: creating ? 0.7 : 1,
                },
              ]}
            >
              {creating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={[styles.createText, { color: selected ? '#0a0a0f' : colors.textDim }]}>
                  Create party
                </Text>
              )}
            </PressableScale>
          </GlassPanel>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  newBtn: { borderWidth: 1, borderRadius: borderRadius.full, paddingHorizontal: 12, paddingVertical: 7 },
  newBtnText: { fontSize: 12, fontWeight: '900' },
  hero: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md + 4,
    minHeight: 176,
    justifyContent: 'center',
  },
  halo: { position: 'absolute', right: -58, top: -72 },
  heroCopy: { maxWidth: '86%' },
  kicker: { fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  heroTitle: { fontSize: editorial.title + 3, fontWeight: '900', lineHeight: 30, marginTop: 6 },
  heroSub: { fontSize: editorial.body, lineHeight: 20, marginTop: 8, marginBottom: 16 },
  list: { paddingHorizontal: spacing.md, gap: 12, marginTop: spacing.md },
  card: { padding: 12 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  openArea: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  coverWrap: { position: 'relative' },
  cover: { width: 78, height: 108, borderRadius: radius.card - 4 },
  statusPill: { position: 'absolute', top: 5, left: 5, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 3 },
  statusText: { color: '#fff', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.7 },
  cardBody: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '800', lineHeight: 20 },
  cardMeta: { fontSize: 12, marginTop: 4 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8 },
  hostName: { fontSize: 12, maxWidth: 100 },
  dot: { fontSize: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', marginTop: 9 },
  memberAvatar: { borderWidth: 1.5, borderRadius: 14, marginRight: -6 },
  moreMembers: { fontSize: 12, marginLeft: 10, fontWeight: '700' },
  joinBtn: { borderWidth: 1, borderRadius: borderRadius.full, paddingHorizontal: 14, paddingVertical: 8 },
  joinText: { fontSize: 12, fontWeight: '900' },
  statePanel: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    paddingVertical: space.stage,
    paddingHorizontal: space.comfortable,
    alignItems: 'center',
  },
  stateIcon: { fontSize: 38 },
  stateTitle: { fontSize: 18, fontWeight: '900', marginTop: 8, textAlign: 'center' },
  stateText: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 6, marginBottom: 16 },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  sheet: {
    padding: spacing.md + 2,
    paddingBottom: 28,
    borderTopLeftRadius: radius.stage,
    borderTopRightRadius: panel.notch,
    borderBottomLeftRadius: panel.notch,
  },
  grabber: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontWeight: '900' },
  sheetSub: { fontSize: 13, marginTop: 3, marginBottom: 14 },
  inputLabel: { fontSize: 12, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    height: 46,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  selectedCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 9, marginTop: 12 },
  selectedImage: { width: 46, height: 64, borderRadius: 8 },
  selectedCopy: { flex: 1 },
  selectedTitle: { fontSize: 14, fontWeight: '800' },
  selectedMeta: { fontSize: 12.5, marginTop: 3 },
  resultList: { maxHeight: 260, marginTop: 8 },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  resultImage: { width: 38, height: 52, borderRadius: 6 },
  resultTitle: { fontSize: 13.5, fontWeight: '700' },
  resultMeta: { fontSize: 12, marginTop: 2 },
  noResults: { fontSize: 12.5, marginTop: 14, textAlign: 'center' },
  errorText: { fontSize: 12.5, marginTop: 10 },
  createBtn: {
    marginTop: 16,
    borderRadius: radius.card,
    borderWidth: 1,
    borderLeftWidth: panel.spine,
    paddingVertical: 14,
    alignItems: 'center',
  },
  createText: { fontSize: 14, fontWeight: '900' },
});
