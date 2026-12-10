import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { alpha, neon, panel, radius, space } from '../theme/cinematic';
import { api } from '../services/api';
import { getLocalRecord, listLocalRecords, putLocalRecord, removeLocalRecord } from '../services/localRepo';
import type {
  Anime,
  VibeAreaGroup,
  VibeAreaTitle,
  VibeCheckInResponse,
  VibeLeaderboardResponse,
  VibeLeaderboardRow,
  VibeLivePin,
  VibeNearbyResponse,
  VibeResponse,
} from '../types';
import { formatCount } from '../utils/helpers';
import ScreenHeader from '../components/ScreenHeader';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import SafeImage from '../components/SafeImage';
import AnimatedTabBar, { type AnimatedTabItem } from '../components/AnimatedTabBar';
import CoarseRadar from '../components/vibe/CoarseRadar';
import VibeLiveMap from '../components/vibe/VibeLiveMap';

type VibeTab = 'global' | 'around' | 'board';

const VIBE_TABS: AnimatedTabItem<VibeTab>[] = [
  { key: 'global', label: 'Global', emoji: '🌐' },
  { key: 'around', label: 'Around you', emoji: '📡' },
  { key: 'board', label: 'State board', emoji: '🏆' },
];

interface CoarseScope {
  area: string;
  city: string;
  state: string;
}

interface LocalCheckInData extends CoarseScope {
  mediaId: number;
  mediaTitle: string;
  mediaImage?: string | null;
  createdAt: number;
  synced: boolean;
}

interface LocalCheckIn extends LocalCheckInData {
  id: string;
}

interface LocalLivePinData extends CoarseScope {
  lat: number;
  lng: number;
  accuracy: number | null;
  mediaId: number;
  mediaTitle: string;
  mediaImage?: string | null;
  createdAt: number;
  synced: boolean;
}

interface LocalLivePin extends LocalLivePinData {
  id: string;
}

interface TrackerLite {
  animeId: number;
  title: string;
  image?: string;
  status?: string;
  progress?: number;
  updatedAt?: number;
}

const EMPTY_SCOPE: CoarseScope = { area: '', city: '', state: '' };
const LIVE_PIN_WINDOW_MS = 30 * 60 * 1000;

function isFreshLivePin(createdAt?: number): boolean {
  return typeof createdAt === 'number' && Date.now() - createdAt < LIVE_PIN_WINDOW_MS;
}

function clean(value?: string | null): string {
  return typeof value === 'string' ? value.trim().slice(0, 60) : '';
}

function animeTitle(value?: Anime['title'] | null): string {
  return value?.english || value?.userPreferred || value?.romaji || value?.native || 'Untitled';
}

function animeCover(value?: Anime['coverImage'] | null): string | null {
  return value?.extraLarge || value?.large || value?.medium || null;
}

function formatStamp(value?: string | number | null): string {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-IN');
}

function scopeKey(value: CoarseScope): string {
  return [value.state, value.city, value.area].map((part) => clean(part).toLowerCase()).join('|');
}

function scopeMatches(value: CoarseScope, target: CoarseScope): boolean {
  const hasFilter = clean(target.area) || clean(target.city) || clean(target.state);
  if (!hasFilter) return true;
  const matches = (a: string, b: string) => !b || a.toLowerCase() === b.toLowerCase();
  return (
    matches(clean(value.area), clean(target.area)) &&
    matches(clean(value.city), clean(target.city)) &&
    matches(clean(value.state), clean(target.state))
  );
}

function formatScope(value: CoarseScope): string {
  return [value.area, value.city, value.state].map(clean).filter(Boolean).join(' · ');
}

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : String(error || '');
  return message || fallback;
}

function SectionTitle({
  eyebrow,
  title,
  meta,
  tint,
  actionLabel,
  onAction,
}: {
  eyebrow?: string;
  title: string;
  meta?: string;
  tint: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <View style={{ flex: 1 }}>
        {!!eyebrow && (
          <Text style={[styles.sectionEyebrow, { color: tint }]}>{eyebrow}</Text>
        )}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      </View>
      {!!meta && (
        <Text style={[styles.sectionMeta, { color: colors.textDim }]} numberOfLines={1}>
          {meta}
        </Text>
      )}
      {!!actionLabel && !!onAction && (
        <PressableScale onPress={onAction} scaleTo={0.92} accessibilityLabel={actionLabel}>
          <Text style={[styles.sectionAction, { color: tint }]}>{actionLabel}</Text>
        </PressableScale>
      )}
    </View>
  );
}

function SourcePill({ label, tint }: { label: string; tint: string }) {
  return (
    <View style={[styles.sourcePill, { borderColor: alpha(tint, 0.4), backgroundColor: alpha(tint, 0.12) }]}>
      <Text style={[styles.sourcePillText, { color: tint }]}>{label}</Text>
    </View>
  );
}

function StatCard({
  icon,
  label,
  value,
  tint,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  tint: string;
}) {
  const { colors } = useTheme();
  return (
    <NeonSurface tint={tint} style={styles.statCard}>
      <Ionicons name={icon} size={15} color={tint} />
      <Text style={[styles.statValue, { color: colors.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: colors.textDim }]} numberOfLines={1}>
        {label}
      </Text>
    </NeonSurface>
  );
}

function PulseRow({
  rank,
  title,
  image,
  meta,
  tint,
  onPress,
}: {
  rank: number;
  title: string;
  image?: string | null;
  meta: string;
  tint: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <FadeInView delay={Math.min(rank - 1, 8) * 42} duration={420} offset={12}>
      <PressableScale
        onPress={onPress}
        scaleTo={0.97}
        accessibilityLabel={`Open ${title}`}
        style={styles.row}
      >
        <NeonSurface tint={tint} style={styles.rowSurface}>
          <View
            pointerEvents="none"
            style={[styles.rowInkSpine, { backgroundColor: alpha(tint, 0.9) }]}
          />
          <Text style={[styles.rank, { color: tint }]}>{String(rank).padStart(2, '0')}</Text>
          <SafeImage
            uri={image}
            style={[styles.rowCover, { backgroundColor: colors.surfaceLight }]}
            fallbackLabel={title}
            accessibilityLabel={`${title} cover`}
          />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>
              {title}
            </Text>
            <Text style={[styles.rowMeta, { color: colors.textMuted }]} numberOfLines={1}>
              {meta}
            </Text>
            <View style={[styles.meter, { backgroundColor: alpha(tint, 0.14) }]}>
              <View style={[styles.meterFill, { backgroundColor: tint, width: `${Math.max(12, 100 - rank * 8)}%` }]} />
            </View>
          </View>
          <Ionicons name="chevron-forward" size={15} color={colors.textDim} />
        </NeonSurface>
      </PressableScale>
    </FadeInView>
  );
}

function StateRow({
  rank,
  item,
  tint,
}: {
  rank: number;
  item: VibeLeaderboardRow;
  tint: string;
}) {
  const { colors } = useTheme();
  const accent = rank === 1 ? neon.amber : rank === 2 ? neon.cyan : rank === 3 ? neon.violet : tint;
  return (
    <FadeInView delay={Math.min(rank - 1, 10) * 38} duration={420} offset={10}>
      <NeonSurface tint={accent} style={styles.stateRow}>
        <View
          pointerEvents="none"
          style={[styles.rowInkSpine, { backgroundColor: alpha(accent, 0.9) }]}
        />
        <View style={[styles.stateRank, { backgroundColor: alpha(accent, 0.16) }]}>
          <Text style={[styles.stateRankText, { color: accent }]}>{rank}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.stateName, { color: colors.text }]} numberOfLines={1}>
            {item.state}
          </Text>
          <Text style={[styles.stateMeta, { color: colors.textMuted }]} numberOfLines={1}>
            {formatCount(item.fans)} fans · {formatCount(item.titles)} titles · {formatCount(item.areas)} areas
          </Text>
        </View>
        <Ionicons name="pulse" size={16} color={accent} />
      </NeonSurface>
    </FadeInView>
  );
}

function EmptyCard({
  emoji,
  title,
  message,
  tint,
  actionLabel,
  onAction,
}: {
  emoji: string;
  title: string;
  message: string;
  tint: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <FadeInView delay={30} duration={420}>
      <NeonSurface tint={tint} style={styles.emptyCard}>
        <View style={[styles.emptyIcon, { backgroundColor: alpha(tint, 0.14) }]}>
          <Text style={styles.emptyEmoji}>{emoji}</Text>
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>{message}</Text>
        {!!actionLabel && !!onAction && (
          <PressableScale
            onPress={onAction}
            scaleTo={0.95}
            accessibilityLabel={actionLabel}
            style={[styles.emptyButton, { borderColor: alpha(tint, 0.42), backgroundColor: alpha(tint, 0.14) }]}
          >
            <Text style={[styles.emptyButtonText, { color: tint }]}>{actionLabel}</Text>
          </PressableScale>
        )}
      </NeonSurface>
    </FadeInView>
  );
}

function LoadingCard({ label, tint }: { label: string; tint: string }) {
  const { colors } = useTheme();
  return (
    <NeonSurface tint={tint} style={styles.loadingCard}>
      <ActivityIndicator color={tint} size="small" />
      <Text style={[styles.loadingText, { color: colors.textMuted }]}>{label}</Text>
      <View style={[styles.loadingLine, { backgroundColor: colors.surfaceLight }]} />
      <View style={[styles.loadingLineShort, { backgroundColor: colors.surfaceLight }]} />
    </NeonSurface>
  );
}

export default function VibeScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [tab, setTab] = useState<VibeTab>('global');
  const activeTint = tab === 'around' ? neon.magenta : tab === 'board' ? neon.amber : neon.cyan;

  const [data, setData] = useState<VibeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tracker, setTracker] = useState<TrackerLite[]>([]);
  const [localCheckIns, setLocalCheckIns] = useState<LocalCheckIn[]>([]);

  const [draft, setDraft] = useState<CoarseScope>(EMPTY_SCOPE);
  const [scope, setScope] = useState<CoarseScope>(EMPTY_SCOPE);
  const [nearby, setNearby] = useState<VibeNearbyResponse | null>(null);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [checkInState, setCheckInState] = useState<VibeCheckInResponse | null>(null);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Anime[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  const [board, setBoard] = useState<VibeLeaderboardResponse | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  const [livePins, setLivePins] = useState<VibeLivePin[]>([]);
  const [localLivePin, setLocalLivePin] = useState<LocalLivePin | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const [sharingLive, setSharingLive] = useState(false);
  const [locateSignal, setLocateSignal] = useState(0);
  const [liveMediaId, setLiveMediaId] = useState<number | null>(null);

  const loadLocal = useCallback(async () => {
    try {
      const [trackerRecords, checkInRecords, scopeRecord, liveRecord] = await Promise.all([
        listLocalRecords<TrackerLite>('tracker:entries'),
        listLocalRecords<LocalCheckInData>('vibe:checkins'),
        getLocalRecord<CoarseScope>('vibe:scope', 'current'),
        getLocalRecord<LocalLivePinData>('vibe:live', 'current'),
      ]);
      setTracker(trackerRecords.map((record) => record.data).filter(Boolean));
      setLocalCheckIns(
        checkInRecords
          .map((record) => ({ id: record.id, ...record.data }))
          .filter((item) => Number(item.mediaId) > 0 && !!item.mediaTitle)
      );
      if (liveRecord?.data && isFreshLivePin(liveRecord.data.createdAt)) {
        setLocalLivePin({ id: liveRecord.id, ...liveRecord.data });
      } else {
        setLocalLivePin(null);
      }
      if (scopeRecord?.data) {
        const saved = {
          area: clean(scopeRecord.data.area),
          city: clean(scopeRecord.data.city),
          state: clean(scopeRecord.data.state),
        };
        setScope(saved);
        setDraft(saved);
      }
    } catch {
      // Local storage is optional; the community tabs still work without it.
    }
  }, []);

  const loadGlobal = useCallback(async (refresh = false) => {
    try {
      if (!refresh) setLoading(true);
      setError(null);
      const res = await api.vibe.get();
      setData(res);
    } catch (e) {
      setData(null);
      setError(errorText(e, 'Could not read the community pulse'));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchNearby = useCallback(async (target: CoarseScope, refresh = false) => {
    try {
      if (!refresh) setNearbyLoading(true);
      setNearbyError(null);
      const res = await api.vibeAround.nearby({
        area: clean(target.area) || undefined,
        city: clean(target.city) || undefined,
        state: clean(target.state) || undefined,
      });
      setNearby(res);
    } catch (e) {
      setNearby(null);
      setNearbyError(errorText(e, 'Could not read the local pulse'));
    } finally {
      setNearbyLoading(false);
    }
  }, []);

  const loadCheckIn = useCallback(async () => {
    try {
      setCheckInState(await api.vibeAround.checkIn());
    } catch {
      setCheckInState(null);
    }
  }, []);

  const loadBoard = useCallback(async (refresh = false) => {
    try {
      if (!refresh) setBoardLoading(true);
      setBoardError(null);
      setBoard(await api.vibeAround.leaderboard());
    } catch (e) {
      setBoard(null);
      setBoardError(errorText(e, 'Could not read the state board'));
    } finally {
      setBoardLoading(false);
    }
  }, []);

  const fetchLive = useCallback(async () => {
    try {
      setLiveLoading(true);
      setLiveError(null);
      const res = await api.vibeLive.list();
      setLivePins((res?.pins || []).filter((pin) => Number.isFinite(pin.lat) && Number.isFinite(pin.lng)));
    } catch (e) {
      setLivePins([]);
      setLiveError(errorText(e, 'Could not read the live map'));
    } finally {
      setLiveLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGlobal();
  }, [loadGlobal]);

  useFocusEffect(
    useCallback(() => {
      void loadLocal();
      void loadCheckIn();
    }, [loadCheckIn, loadLocal])
  );

  useEffect(() => {
    if (tab !== 'around') return;
    void fetchNearby(scope);
    void loadCheckIn();
    void fetchLive();
  }, [fetchLive, fetchNearby, loadCheckIn, scope, tab]);

  useEffect(() => {
    if (tab === 'board') void loadBoard();
  }, [loadBoard, tab]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    const jobs: Promise<unknown>[] = [];
    if (tab === 'global') jobs.push(loadGlobal(true), loadLocal());
    if (tab === 'around') jobs.push(fetchNearby(scope, true), loadCheckIn(), loadLocal(), fetchLive());
    if (tab === 'board') jobs.push(loadBoard(true), loadLocal());
    Promise.all(jobs).finally(() => setRefreshing(false));
  }, [fetchLive, fetchNearby, loadBoard, loadCheckIn, loadGlobal, loadLocal, scope, tab]);

  const applyScope = useCallback(async () => {
    const next: CoarseScope = {
      area: clean(draft.area),
      city: clean(draft.city),
      state: clean(draft.state),
    };
    setDraft(next);
    setScope(next);
    setSearched(false);
    setSearchResults([]);
    setActionError(null);
    setSyncNote(null);
    try {
      await putLocalRecord('vibe:scope', next, 'current');
    } catch {
      // Scope still works for this session.
    }
    void fetchNearby(next, true);
  }, [draft, fetchNearby]);

  const runSearch = useCallback(async () => {
    const term = query.trim();
    if (!term) {
      setSearchError('Type an anime title first.');
      return;
    }
    setSearching(true);
    setSearchError(null);
    setActionError(null);
    try {
      const results = await api.search(term, 'anime');
      setSearchResults((results || []).slice(0, 6));
      setSearched(true);
    } catch (e) {
      setSearchResults([]);
      setSearchError(errorText(e, 'Search is unavailable right now'));
    } finally {
      setSearching(false);
    }
  }, [query]);

  const selectForCheckIn = useCallback(
    async (media: Anime) => {
      const next: CoarseScope = {
        area: clean(draft.area),
        city: clean(draft.city),
        state: clean(draft.state),
      };
      if (!next.area || !next.city || !next.state) {
        setActionError('Add area, city and state before marking a title.');
        return;
      }

      const payload: LocalCheckInData = {
        ...next,
        mediaId: media.id,
        mediaTitle: animeTitle(media.title),
        mediaImage: animeCover(media.coverImage),
        createdAt: Date.now(),
        synced: false,
      };

      setSavingCheckIn(true);
      setActionError(null);
      setSyncNote(null);
      try {
        const record = await putLocalRecord('vibe:checkins', payload);
        setLocalCheckIns((prev) => [
          { id: record.id, ...payload },
          ...prev.filter((item) => !(item.mediaId === payload.mediaId && scopeKey(item) === scopeKey(payload))),
        ]);
        setQuery('');
        setSearchResults([]);
        setSearched(false);
      } catch {
        setActionError('Could not save on this device. Check free storage and try again.');
        setSavingCheckIn(false);
        return;
      }

      try {
        await api.vibeAround.setCheckIn({
          ...next,
          mediaId: payload.mediaId,
          mediaTitle: payload.mediaTitle,
          mediaImage: payload.mediaImage,
        });
        setSyncNote('Saved on this device and synced to the community pulse.');
        setLocalCheckIns((prev) => prev.map((item) => (item.mediaId === payload.mediaId ? { ...item, synced: true } : item)));
      } catch (e) {
        const message = String(e instanceof Error ? e.message : e || '');
        setSyncNote(
          /sign in|unauthor|401/i.test(message)
            ? 'Saved on this device. Sign in to share it with your area.'
            : 'Saved on this device. Community sync will resume when ready.'
        );
      } finally {
        setSavingCheckIn(false);
      }
      void fetchNearby(next, true);
    },
    [draft, fetchNearby]
  );

  const localTrackerTitles = useMemo(() => {
    return [...tracker]
      .sort((a, b) => {
        const aLive = a.status === 'Watching' ? 0 : 1;
        const bLive = b.status === 'Watching' ? 0 : 1;
        return aLive - bLive || (b.updatedAt || 0) - (a.updatedAt || 0);
      })
      .slice(0, 6);
  }, [tracker]);

  const liveChoices = useMemo(() => {
    const items: Array<{ mediaId: number; title: string; image: string | null }> = [];
    const seen = new Set<number>();
    const add = (mediaId: number, title: string, image?: string | null) => {
      const id = Number(mediaId);
      if (!id || seen.has(id) || !title) return;
      seen.add(id);
      items.push({ mediaId: id, title, image: image || null });
    };
    for (const item of localCheckIns) add(item.mediaId, item.mediaTitle, item.mediaImage);
    for (const item of localTrackerTitles) add(item.animeId, item.title, item.image);
    return items.slice(0, 5);
  }, [localCheckIns, localTrackerTitles]);

  const selectedLive = liveChoices.find((item) => item.mediaId === liveMediaId) || liveChoices[0] || null;

  const localPinAsDto = useMemo<VibeLivePin | null>(() => {
    if (!localLivePin || !isFreshLivePin(localLivePin.createdAt)) return null;
    const stamp = new Date(localLivePin.createdAt).toISOString();
    return {
      id: localLivePin.id,
      lat: localLivePin.lat,
      lng: localLivePin.lng,
      accuracy: localLivePin.accuracy,
      area: localLivePin.area,
      city: localLivePin.city,
      state: localLivePin.state,
      mediaId: localLivePin.mediaId,
      mediaTitle: localLivePin.mediaTitle,
      mediaImage: localLivePin.mediaImage || null,
      createdAt: stamp,
      updatedAt: stamp,
      expiresAt: new Date(localLivePin.createdAt + LIVE_PIN_WINDOW_MS).toISOString(),
      mine: true,
    };
  }, [localLivePin]);

  const mapPins = useMemo<VibeLivePin[]>(() => {
    const remote = localPinAsDto ? livePins.filter((pin) => !pin.mine) : livePins;
    return localPinAsDto ? [localPinAsDto, ...remote] : remote;
  }, [livePins, localPinAsDto]);

  const mapCenter = useMemo(
    () => (localPinAsDto ? { lat: localPinAsDto.lat, lng: localPinAsDto.lng } : null),
    [localPinAsDto]
  );

  const startLiveLocate = useCallback(() => {
    if (!selectedLive) {
      setLiveError('Track or check in an anime first, then share your live location.');
      return;
    }
    setLiveError(null);
    setLiveNote(null);
    setLocateSignal((value) => value + 1);
  }, [selectedLive]);

  const handleLiveLocation = useCallback(
    async (coords: { lat: number; lng: number; accuracy: number | null }) => {
      if (!selectedLive) {
        setLiveError('Track or check in an anime first, then share your live location.');
        return;
      }
      setSharingLive(true);
      setLiveError(null);
      setLiveNote(null);

      const payload: LocalLivePinData = {
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
        area: clean(draft.area),
        city: clean(draft.city),
        state: clean(draft.state),
        mediaId: selectedLive.mediaId,
        mediaTitle: selectedLive.title,
        mediaImage: selectedLive.image,
        createdAt: Date.now(),
        synced: false,
      };

      let savedId = localLivePin?.id || '';
      try {
        const record = await putLocalRecord('vibe:live', payload, 'current');
        savedId = record.id;
        setLocalLivePin({ id: savedId, ...payload });
        setLiveNote('Live pin saved on this device.');
      } catch {
        setLiveError('Could not save the live pin on this device. Check free storage and try again.');
        setSharingLive(false);
        return;
      }

      try {
        await api.vibeLive.share({
          lat: payload.lat,
          lng: payload.lng,
          accuracy: payload.accuracy,
          area: payload.area,
          city: payload.city,
          state: payload.state,
          mediaId: payload.mediaId,
          mediaTitle: payload.mediaTitle,
          mediaImage: payload.mediaImage,
        });
        const synced = { ...payload, synced: true };
        await putLocalRecord('vibe:live', synced, 'current');
        setLocalLivePin({ id: savedId, ...synced });
        setLiveNote('Sharing live with fans nearby. Your pin expires in 30 minutes.');
        void fetchLive();
      } catch (e) {
        const message = String(e instanceof Error ? e.message : e || '');
        setLiveNote(
          /sign in|unauthor|401/i.test(message)
            ? 'Live pin is on this device. Sign in to share it publicly.'
            : 'Live pin is on this device. Community sync will resume when ready.'
        );
      } finally {
        setSharingLive(false);
      }
    },
    [draft, fetchLive, selectedLive]
  );

  const stopLive = useCallback(async () => {
    setSharingLive(true);
    setLiveError(null);
    try {
      await api.vibeLive.stop();
    } catch (e) {
      setLiveError(errorText(e, 'Could not stop community sync'));
    }
    try {
      await removeLocalRecord('vibe:live', 'current');
    } catch {
      // Local removal is best-effort; the in-memory pin is cleared regardless.
    }
    setLocalLivePin(null);
    setLivePins((prev) => prev.filter((pin) => !pin.mine));
    setLiveNote('Live sharing stopped.');
    setSharingLive(false);
  }, []);

  const openLivePin = useCallback(
    (pin: VibeLivePin) => {
      navigation.navigate('AnimeDetail', { id: pin.mediaId, title: pin.mediaTitle });
    },
    [navigation]
  );

  const scopedCheckIns = useMemo(
    () => localCheckIns.filter((item) => scopeMatches(item, scope)),
    [localCheckIns, scope]
  );

  const localNearbyTitles = useMemo<VibeAreaTitle[]>(() => {
    const map = new Map<number, VibeAreaTitle>();
    for (const item of scopedCheckIns) {
      const current = map.get(item.mediaId);
      if (current) current.fans += 1;
      else {
        map.set(item.mediaId, {
          mediaId: item.mediaId,
          title: item.mediaTitle,
          image: item.mediaImage || null,
          fans: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.fans - a.fans || a.title.localeCompare(b.title));
  }, [scopedCheckIns]);

  const localAreas = useMemo<VibeAreaGroup[]>(() => {
    const map = new Map<string, VibeAreaGroup>();
    for (const item of scopedCheckIns) {
      const key = scopeKey(item);
      const current = map.get(key);
      if (current) {
        current.fans += 1;
        current.titles += 1;
      } else {
        map.set(key, {
          area: item.area,
          city: item.city,
          state: item.state,
          fans: 1,
          titles: 1,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.fans - a.fans || a.area.localeCompare(b.area));
  }, [scopedCheckIns]);

  const localBoard = useMemo<VibeLeaderboardRow[]>(() => {
    const map = new Map<string, VibeLeaderboardRow & { keys: Set<string> }>();
    for (const item of localCheckIns) {
      const state = clean(item.state);
      if (!state) continue;
      const key = state.toLowerCase();
      const current = map.get(key) || {
        state,
        fans: 0,
        titles: 0,
        areas: 0,
        keys: new Set<string>(),
      };
      current.keys.add(`${item.city}|${item.area}|${item.mediaId}`);
      map.set(key, current);
    }
    return [...map.values()]
      .map((item) => ({
        state: item.state,
        fans: item.keys.size,
        titles: item.keys.size,
        areas: new Set([...item.keys].map((key) => key.split('|').slice(0, 2).join('|'))).size,
      }))
      .sort((a, b) => b.fans - a.fans || a.state.localeCompare(b.state));
  }, [localCheckIns]);

  const activeLocalCheckIn = useMemo(
    () => scopedCheckIns[0] || localCheckIns[0] || null,
    [localCheckIns, scopedCheckIns]
  );

  const openAnime = useCallback(
    (mediaId: number, title?: string) => {
      navigation.navigate('AnimeDetail', { id: mediaId, title });
    },
    [navigation]
  );

  const globalTitles = data?.nowWatching || [];
  const aroundTitles = nearby?.nowWatching?.length ? nearby.nowWatching : localNearbyTitles;
  const aroundAreas = nearby?.areas?.length ? nearby.areas : localAreas;
  const aroundFans = nearby?.pulse.fans ?? scopedCheckIns.length;
  const boardRows = board?.states?.length ? board.states : localBoard;
  const usingLocalAround = !nearby?.nowWatching?.length && localNearbyTitles.length > 0;
  const usingLocalBoard = !board?.states?.length && localBoard.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={activeTint} tintAlt={neon.violet} intensity={0.9} />
      <ScreenHeader
        title="Vibe"
        subtitle="What fans are watching right now"
        emoji="📡"
        accent={activeTint}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.stage }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeTint} />
        }
      >
        <View style={styles.tabsWrap}>
          <AnimatedTabBar<VibeTab>
            tabs={VIBE_TABS}
            active={tab}
            onChange={setTab}
            tint={activeTint}
            surface={colors.surface}
            border={colors.border}
            muted={colors.textMuted}
            equal
          />
        </View>

        {tab === 'global' ? (
          <View style={styles.stack}>
            {loading ? (
              <LoadingCard label="Reading the room…" tint={activeTint} />
            ) : data ? (
              <>
                <FadeInView delay={20} duration={460} offset={16} from="left">
                  <NeonSurface tint={activeTint} active style={styles.hero}>
                    <View pointerEvents="none" style={[styles.heroGlow, { backgroundColor: alpha(activeTint, 0.16) }]} />
                    <View pointerEvents="none" style={[styles.heroGlowAlt, { backgroundColor: alpha(neon.cyan, 0.12) }]} />
                    <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(activeTint, 0.95) }]} />
                    <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(activeTint, 0.8) }]} />
                    <View style={styles.heroTop}>
                      <SourcePill label="COMMUNITY PULSE" tint={activeTint} />
                      <Text style={styles.heroLive}>● LIVE</Text>
                    </View>
                    <Text style={[styles.heroTitle, { color: colors.text }]}>
                      {data.pulse.fans > 0
                        ? `${formatCount(data.pulse.fans)} fans are watching something right now`
                        : 'The room is quiet — start the wave'}
                    </Text>
                    <Text style={[styles.heroText, { color: colors.textMuted }]}>
                      A privacy-first roll-up of the last {data.windowDays} days. Only counts — never names,
                      never anyone's list.
                    </Text>
                  </NeonSurface>
                </FadeInView>

                <View style={styles.statRow}>
                  <StatCard icon="people-outline" label="Fans" value={formatCount(data.pulse.fans)} tint={neon.cyan} />
                  <StatCard icon="film-outline" label="Titles" value={formatCount(data.pulse.titles)} tint={neon.violet} />
                  <StatCard icon="tv-outline" label="Episodes" value={formatCount(data.pulse.episodes)} tint={neon.magenta} />
                  <StatCard icon="radio-outline" label="Rooms" value={formatCount(data.pulse.liveRooms)} tint={neon.green} />
                </View>

                {data.liveRooms.length > 0 ? (
                  <View>
                    <SectionTitle eyebrow="HAPPENING NOW" title="Live watch parties" tint={neon.green} meta={`${data.liveRooms.length} rooms`} />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roomScroll}>
                      {data.liveRooms.map((room) => (
                        <PressableScale
                          key={room.id}
                          onPress={() => navigation.navigate('WatchPartyRoom', { id: room.id })}
                          scaleTo={0.95}
                          accessibilityLabel={`Open ${room.title}`}
                        >
                          <NeonSurface tint={neon.green} style={styles.roomCard}>
                            <SafeImage
                              uri={room.image}
                              style={styles.roomCover}
                              fallbackLabel={room.title}
                              accessibilityLabel={`${room.title} cover`}
                            />
                            <View style={styles.roomBadge}>
                              <Text style={styles.roomBadgeText}>LIVE</Text>
                            </View>
                            <Text style={[styles.roomTitle, { color: colors.text }]} numberOfLines={2}>
                              {room.title}
                            </Text>
                            <Text style={[styles.roomMeta, { color: colors.textDim }]} numberOfLines={1}>
                              EP {room.episode} · {formatCount(room.members)} in room
                            </Text>
                          </NeonSurface>
                        </PressableScale>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}

                <View>
                  <SectionTitle eyebrow="TRENDING" title="Now watching" tint={activeTint} meta={`${globalTitles.length} titles`} />
                  {globalTitles.length === 0 ? (
                    <EmptyCard
                      emoji="🌙"
                      title="No activity in this window"
                      message="When fans update their lists, the community pulse lights up here."
                      tint={activeTint}
                      actionLabel="Open my tracker"
                      onAction={() => navigation.navigate('Tracker')}
                    />
                  ) : (
                    <View style={styles.list}>
                      {globalTitles.map((item, index) => (
                        <PulseRow
                          key={item.mediaId}
                          rank={index + 1}
                          title={item.title}
                          image={item.image}
                          meta={`${formatCount(item.fans)} fans · ${formatCount(item.events)} logs`}
                          tint={index === 0 ? neon.magenta : activeTint}
                          onPress={() => openAnime(item.mediaId, item.title)}
                        />
                      ))}
                    </View>
                  )}
                </View>
              </>
            ) : (
              <>
                {!!error && (
                  <NeonSurface tint={neon.amber} style={styles.noticeCard}>
                    <Ionicons name="cloud-offline-outline" size={15} color={neon.amber} />
                    <Text style={[styles.noticeText, { color: colors.textMuted }]}>
                      Community pulse is offline right now. Your device-local vibe is shown below.
                    </Text>
                  </NeonSurface>
                )}
                <FadeInView delay={20} duration={460} from="left">
                  <NeonSurface tint={activeTint} active style={styles.hero}>
                    <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(activeTint, 0.95) }]} />
                    <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(activeTint, 0.8) }]} />
                    <View style={styles.heroTop}>
                      <SourcePill label="ON THIS DEVICE" tint={activeTint} />
                      <Text style={styles.heroLive}>● LOCAL</Text>
                    </View>
                    <Text style={[styles.heroTitle, { color: colors.text }]}>
                      Your watchlist is your first vibe
                    </Text>
                    <Text style={[styles.heroText, { color: colors.textMuted }]}>
                      {tracker.length > 0
                        ? `${tracker.length} titles are saved here. Nothing is uploaded without a check-in.`
                        : 'Track a title or make a coarse-area check-in to start your local pulse.'}
                    </Text>
                  </NeonSurface>
                </FadeInView>
                <View style={styles.statRow}>
                  <StatCard icon="people-outline" label="Tracked" value={formatCount(tracker.length)} tint={neon.cyan} />
                  <StatCard icon="bookmark-outline" label="Check-ins" value={formatCount(localCheckIns.length)} tint={neon.magenta} />
                  <StatCard icon="tv-outline" label="Episodes" value={formatCount(tracker.reduce((sum, item) => sum + (item.progress || 0), 0))} tint={neon.violet} />
                  <StatCard icon="radio-outline" label="Rooms" value="0" tint={neon.green} />
                </View>
                {localTrackerTitles.length > 0 ? (
                  <View>
                    <SectionTitle eyebrow="YOUR LIST" title="Locally tracked" tint={activeTint} meta={`${localTrackerTitles.length} titles`} />
                    <View style={styles.list}>
                      {localTrackerTitles.map((item, index) => (
                        <PulseRow
                          key={item.animeId}
                          rank={index + 1}
                          title={item.title}
                          image={item.image}
                          meta={`${item.status || 'Tracked'} · saved on this device`}
                          tint={activeTint}
                          onPress={() => openAnime(item.animeId, item.title)}
                        />
                      ))}
                    </View>
                  </View>
                ) : (
                  <EmptyCard
                    emoji="✨"
                    title="Nothing tracked yet"
                    message="Add anime to your tracker and this screen will immediately feel alive."
                    tint={activeTint}
                    actionLabel="Open tracker"
                    onAction={() => navigation.navigate('Tracker')}
                  />
                )}
              </>
            )}

            <FadeInView delay={180} duration={420}>
              <NeonSurface tint={neon.violet} style={styles.privacyCard}>
                <Ionicons name="lock-closed-outline" size={16} color={neon.violet} />
                <Text style={[styles.privacyTitle, { color: colors.text }]}>🔒 Privacy first</Text>
                <Text style={[styles.privacyText, { color: colors.textMuted }]}>
                  Vibe only counts. No usernames, no user ids and no individual watchlists are returned —
                  just the shape of the fandom.
                </Text>
              </NeonSurface>
            </FadeInView>
          </View>
        ) : null}

        {tab === 'around' ? (
          <View style={styles.stack}>
            <FadeInView delay={10} duration={460} offset={16} from="left">
              <NeonSurface tint={activeTint} active style={styles.liveCard}>
                <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(activeTint, 0.95) }]} />
                <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(activeTint, 0.8) }]} />
                <View style={styles.cardHead}>
                  <Ionicons name="locate-outline" size={16} color={activeTint} />
                  <Text style={[styles.cardEyebrow, { color: activeTint }]}>LIVE GPS MAP</Text>
                  <Text style={[styles.sectionMeta, { color: colors.textDim }]}>
                    {formatCount(mapPins.length)} pins
                  </Text>
                </View>
                <Text style={[styles.note, { color: colors.textMuted }]}>
                  Tap “Share live location” to turn on GPS. Other fans then see your pin and anime on
                  this map while it is active. Turn it off any time.
                </Text>

                <VibeLiveMap
                  pins={mapPins}
                  center={mapCenter}
                  tint={activeTint}
                  height={260}
                  locateSignal={locateSignal}
                  onPinPress={openLivePin}
                  onLocation={(coords) => void handleLiveLocation(coords)}
                  onLocationError={(message) => setLiveError(message)}
                />

                {liveLoading && mapPins.length === 0 ? (
                  <Text style={[styles.note, { color: colors.textDim }]}>Loading live pins…</Text>
                ) : null}

                <View style={styles.liveTitleRow}>
                  {liveChoices.length === 0 ? (
                    <Text style={[styles.note, { color: colors.textMuted }]}>
                      Track or check in an anime first, then choose what to show on the map.
                    </Text>
                  ) : (
                    liveChoices.map((item) => {
                      const active = selectedLive?.mediaId === item.mediaId;
                      return (
                        <PressableScale
                          key={item.mediaId}
                          onPress={() => setLiveMediaId(item.mediaId)}
                          scaleTo={0.94}
                          accessibilityLabel={`Show ${item.title} on live map`}
                          style={[
                            styles.liveTitleChip,
                            {
                              borderColor: active ? activeTint : colors.border,
                              backgroundColor: active ? alpha(activeTint, 0.16) : colors.surface,
                            },
                          ]}
                        >
                          <Text
                            style={[styles.liveTitleText, { color: active ? activeTint : colors.textMuted }]}
                            numberOfLines={1}
                          >
                            {item.title}
                          </Text>
                        </PressableScale>
                      );
                    })
                  )}
                </View>

                <PressableScale
                  onPress={localPinAsDto ? () => void stopLive() : startLiveLocate}
                  disabled={sharingLive}
                  scaleTo={0.96}
                  accessibilityLabel={localPinAsDto ? 'Stop live location sharing' : 'Share live location'}
                  style={[
                    styles.liveButton,
                    {
                      backgroundColor: localPinAsDto ? alpha(neon.rose, 0.16) : activeTint,
                      borderColor: localPinAsDto ? alpha(neon.rose, 0.5) : activeTint,
                    },
                  ]}
                >
                  <Ionicons
                    name={localPinAsDto ? 'power-outline' : 'locate-outline'}
                    size={14}
                    color={localPinAsDto ? neon.rose : '#08090f'}
                  />
                  <Text style={[styles.liveButtonText, { color: localPinAsDto ? neon.rose : '#08090f' }]}>
                    {sharingLive
                      ? 'Working…'
                      : localPinAsDto
                        ? 'Stop live sharing'
                        : 'Share live location'}
                  </Text>
                </PressableScale>

                {!!liveNote && <Text style={[styles.inlineSuccess, { color: neon.green }]}>{liveNote}</Text>}
                {!!liveError && <Text style={[styles.inlineError, { color: neon.rose }]}>{liveError}</Text>}
                <Text style={[styles.note, { color: colors.textDim }]}>
                  {localPinAsDto
                    ? `Live as ${localPinAsDto.mediaTitle} · expires ${formatStamp(localPinAsDto.expiresAt)}`
                    : selectedLive
                      ? `Ready to share as ${selectedLive.title}`
                      : 'No anime selected yet.'}
                </Text>
              </NeonSurface>
            </FadeInView>

            <FadeInView delay={20} duration={460} offset={16}>
              <CoarseRadar
                area={scope.area}
                city={scope.city}
                state={scope.state}
                fans={aroundFans}
                tint={activeTint}
              />
            </FadeInView>

            <FadeInView delay={45} duration={440} offset={12}>
              <NeonSurface tint={activeTint} style={styles.formCard}>
                <View style={styles.cardHead}>
                  <Ionicons name="options-outline" size={16} color={activeTint} />
                  <Text style={[styles.cardEyebrow, { color: activeTint }]}>SET YOUR COARSE AREA</Text>
                </View>
                <Text style={[styles.note, { color: colors.textMuted }]}>
                  Type an area, city and state by hand for coarse check-ins. This radar stays label-only;
                  GPS is used only if you explicitly turn on the live map above.
                </Text>

                <View style={styles.formRow}>
                  <View style={styles.field}>
                    <Text style={[styles.fieldLabel, { color: colors.textDim }]}>AREA</Text>
                    <TextInput
                      value={draft.area}
                      onChangeText={(text) => setDraft((prev) => ({ ...prev, area: text }))}
                      placeholder="e.g. Andheri"
                      placeholderTextColor={colors.textDim}
                      autoCapitalize="words"
                      autoCorrect={false}
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                    />
                  </View>
                  <View style={styles.field}>
                    <Text style={[styles.fieldLabel, { color: colors.textDim }]}>CITY</Text>
                    <TextInput
                      value={draft.city}
                      onChangeText={(text) => setDraft((prev) => ({ ...prev, city: text }))}
                      placeholder="e.g. Mumbai"
                      placeholderTextColor={colors.textDim}
                      autoCapitalize="words"
                      autoCorrect={false}
                      style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                    />
                  </View>
                </View>
                <View style={styles.field}>
                  <Text style={[styles.fieldLabel, { color: colors.textDim }]}>STATE</Text>
                  <TextInput
                    value={draft.state}
                    onChangeText={(text) => setDraft((prev) => ({ ...prev, state: text }))}
                    placeholder="e.g. Maharashtra"
                    placeholderTextColor={colors.textDim}
                    autoCapitalize="words"
                    autoCorrect={false}
                    style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                  />
                </View>

                <PressableScale
                  onPress={() => void applyScope()}
                  scaleTo={0.96}
                  accessibilityLabel="Update local pulse"
                  style={[styles.primaryButton, { backgroundColor: activeTint }]}
                >
                  <Ionicons name="refresh-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.primaryButtonText}>Update local pulse</Text>
                </PressableScale>
                <Text style={[styles.note, { color: colors.textDim }]}>
                  {formatScope(scope) ? `Showing: ${formatScope(scope)}` : 'Showing: all areas (no filter)'}
                </Text>
              </NeonSurface>
            </FadeInView>

            {nearbyLoading ? (
              <LoadingCard label="Reading the local pulse…" tint={activeTint} />
            ) : nearbyError && aroundTitles.length === 0 ? (
              <NeonSurface tint={neon.amber} style={styles.noticeCard}>
                <Ionicons name="cloud-offline-outline" size={15} color={neon.amber} />
                <Text style={[styles.noticeText, { color: colors.textMuted }]}>
                  Community nearby is unavailable ({nearbyError}). Local check-ins are still usable.
                </Text>
              </NeonSurface>
            ) : null}

            <View style={styles.statRow}>
              <StatCard icon="people-outline" label="Fans" value={formatCount(aroundFans)} tint={activeTint} />
              <StatCard icon="film-outline" label="Titles" value={formatCount(aroundTitles.length)} tint={neon.violet} />
              <StatCard icon="location-outline" label="Areas" value={formatCount(aroundAreas.length)} tint={neon.cyan} />
              <StatCard icon="phone-portrait-outline" label="Local" value={formatCount(scopedCheckIns.length)} tint={neon.green} />
            </View>

            <View>
              <SectionTitle
                eyebrow={usingLocalAround ? 'ON THIS DEVICE' : 'NEARBY'}
                title="Around-you titles"
                tint={activeTint}
                meta={`${aroundTitles.length} titles`}
              />
              {aroundTitles.length === 0 ? (
                <EmptyCard
                  emoji="📡"
                  title="No check-ins in this scope yet"
                  message="Mark an anime below with your coarse area. It will appear here instantly, even before community sync is ready."
                  tint={activeTint}
                />
              ) : (
                <View style={styles.list}>
                  {aroundTitles.map((item, index) => (
                    <PulseRow
                      key={item.mediaId}
                      rank={index + 1}
                      title={item.title}
                      image={item.image}
                      meta={`${formatCount(item.fans)} ${item.fans === 1 ? 'fan' : 'fans'} · ${usingLocalAround ? 'on this device' : 'in this scope'}`}
                      tint={activeTint}
                      onPress={() => openAnime(item.mediaId, item.title)}
                    />
                  ))}
                </View>
              )}
            </View>

            <View>
              <SectionTitle eyebrow="COARSE LABELS" title="Area groups" tint={neon.cyan} meta={`${aroundAreas.length} areas`} />
              {aroundAreas.length === 0 ? (
                <EmptyCard
                  emoji="🗺️"
                  title="No area groups yet"
                  message="This radar uses manual labels only. Check in with an area, city and state to create a group."
                  tint={neon.cyan}
                />
              ) : (
                <View style={styles.list}>
                  {aroundAreas.map((item, index) => (
                    <FadeInView key={`${item.area}-${item.city}-${item.state}`} delay={index * 35} duration={400} offset={8}>
                      <NeonSurface tint={neon.cyan} style={styles.areaRow}>
                        <View style={styles.areaIndex}>
                          <Text style={[styles.areaIndexText, { color: neon.cyan }]}>{String(index + 1).padStart(2, '0')}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.areaName, { color: colors.text }]} numberOfLines={1}>
                            {[item.area, item.city, item.state].map(clean).filter(Boolean).join(' · ')}
                          </Text>
                          <Text style={[styles.areaMeta, { color: colors.textMuted }]}>
                            {formatCount(item.fans)} fans · {formatCount(item.titles)} titles
                          </Text>
                        </View>
                      </NeonSurface>
                    </FadeInView>
                  ))}
                </View>
              )}
            </View>

            <FadeInView delay={100} duration={440}>
              <NeonSurface tint={neon.magenta} active style={styles.checkInCard}>
                <View style={styles.cardHead}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={neon.magenta} />
                  <Text style={[styles.cardEyebrow, { color: neon.magenta }]}>MARK WHAT I'M WATCHING</Text>
                </View>

                {activeLocalCheckIn ? (
                  <View style={[styles.checkInBlock, { borderColor: alpha(neon.green, 0.35), backgroundColor: alpha(neon.green, 0.08) }]}>
                    <Text style={[styles.checkInTitle, { color: colors.text }]} numberOfLines={1}>
                      {activeLocalCheckIn.mediaTitle}
                    </Text>
                    <Text style={[styles.checkInMeta, { color: colors.textMuted }]}>
                      {formatScope(activeLocalCheckIn)} · {activeLocalCheckIn.synced ? 'Synced' : 'On this device'}
                    </Text>
                  </View>
                ) : null}

                {checkInState?.authenticated === false ? (
                  <Text style={[styles.note, { color: colors.textMuted }]}>
                    You can check in on this device now. Sign in only if you want to share it publicly.
                  </Text>
                ) : null}

                <TextInput
                  value={query}
                  onChangeText={(text) => {
                    setQuery(text);
                    setSearched(false);
                    setSearchError(null);
                    setSyncNote(null);
                  }}
                  placeholder="Search an anime title"
                  placeholderTextColor={colors.textDim}
                  autoCorrect={false}
                  style={[styles.input, styles.searchInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
                />
                <PressableScale
                  onPress={() => void runSearch()}
                  scaleTo={0.96}
                  accessibilityLabel="Search anime"
                  style={[styles.primaryButton, { backgroundColor: alpha(neon.magenta, 0.18), borderColor: alpha(neon.magenta, 0.42) }]}
                >
                  <Ionicons name="search-outline" size={14} color={neon.magenta} />
                  <Text style={[styles.primaryButtonText, { color: neon.magenta }]}>
                    {searching ? 'Searching…' : 'Search anime'}
                  </Text>
                </PressableScale>

                {!!searchError && <Text style={[styles.inlineError, { color: neon.rose }]}>{searchError}</Text>}
                {!!actionError && <Text style={[styles.inlineError, { color: neon.rose }]}>{actionError}</Text>}
                {!!syncNote && <Text style={[styles.inlineSuccess, { color: neon.green }]}>{syncNote}</Text>}
                {searched && searchResults.length === 0 && !searching ? (
                  <Text style={[styles.inlineError, { color: colors.textMuted }]}>
                    No anime matched that title. Try a shorter or more exact name.
                  </Text>
                ) : null}

                {searchResults.map((media) => (
                  <PressableScale
                    key={media.id}
                    onPress={() => void selectForCheckIn(media)}
                    disabled={savingCheckIn}
                    scaleTo={0.97}
                    accessibilityLabel={`Mark ${animeTitle(media.title)}`}
                    style={styles.resultRow}
                  >
                    <SafeImage
                      uri={animeCover(media.coverImage)}
                      style={[styles.resultCover, { backgroundColor: colors.surfaceLight }]}
                      fallbackLabel={animeTitle(media.title)}
                      accessibilityLabel={`${animeTitle(media.title)} cover`}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={2}>
                        {animeTitle(media.title)}
                      </Text>
                      <Text style={[styles.resultMeta, { color: colors.textDim }]}>
                        {media.format || 'Anime'}
                        {media.seasonYear ? ` · ${media.seasonYear}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.resultAction, { color: neon.magenta }]}>
                      {savingCheckIn ? '…' : 'Mark'}
                    </Text>
                  </PressableScale>
                ))}

                {checkInState?.authenticated === false ? (
                  <PressableScale
                    onPress={() => navigation.navigate('Login')}
                    scaleTo={0.95}
                    accessibilityLabel="Sign in to sync check-ins"
                    style={[styles.secondaryButton, { borderColor: alpha(neon.cyan, 0.4) }]}
                  >
                    <Text style={[styles.secondaryButtonText, { color: neon.cyan }]}>Sign in to sync publicly</Text>
                  </PressableScale>
                ) : null}
              </NeonSurface>
            </FadeInView>

            <FadeInView delay={130} duration={420}>
              <NeonSurface tint={neon.violet} style={styles.privacyCard}>
                <Ionicons name="lock-closed-outline" size={16} color={neon.violet} />
                <Text style={[styles.privacyTitle, { color: colors.text }]}>🔒 You control the map</Text>
                <Text style={[styles.privacyText, { color: colors.textMuted }]}>
                  Coarse radar and check-ins stay label-only. GPS coordinates are used only while you
                  explicitly share a live pin, expire automatically, and public responses never include
                  usernames or user ids.
                </Text>
              </NeonSurface>
            </FadeInView>
          </View>
        ) : null}

        {tab === 'board' ? (
          <View style={styles.stack}>
            <FadeInView delay={20} duration={460} from="left">
              <NeonSurface tint={activeTint} active style={styles.boardIntro}>
                <View pointerEvents="none" style={[styles.heroInkSpine, { backgroundColor: alpha(activeTint, 0.95) }]} />
                <View pointerEvents="none" style={[styles.heroInkCut, { backgroundColor: alpha(activeTint, 0.8) }]} />
                <View style={styles.heroTop}>
                  <SourcePill label="STATE ACTIVITY" tint={activeTint} />
                  <Ionicons name="trophy-outline" size={17} color={activeTint} />
                </View>
                <Text style={[styles.heroTitle, { color: colors.text }]}>State board</Text>
                <Text style={[styles.heroText, { color: colors.textMuted }]}>
                  Whole states, ranked by fans, titles and coarse areas. Nobody is named or ranked personally.
                </Text>
              </NeonSurface>
            </FadeInView>

            {boardLoading ? (
              <LoadingCard label="Counting states…" tint={activeTint} />
            ) : boardError && !usingLocalBoard ? (
              <NeonSurface tint={neon.amber} style={styles.noticeCard}>
                <Ionicons name="cloud-offline-outline" size={15} color={neon.amber} />
                <Text style={[styles.noticeText, { color: colors.textMuted }]}>
                  Community board is unavailable ({boardError}). Device-local check-ins are shown instead.
                </Text>
              </NeonSurface>
            ) : null}

            <View>
              <SectionTitle
                eyebrow={usingLocalBoard ? 'ON THIS DEVICE' : 'COMMUNITY'}
                title="Top states"
                tint={activeTint}
                meta={`${boardRows.length} states`}
              />
              {boardRows.length === 0 ? (
                <EmptyCard
                  emoji="🏆"
                  title="No state activity yet"
                  message="Check in with an area, city and state. A state appears here as soon as its first local marker exists."
                  tint={activeTint}
                  actionLabel="Go to Around you"
                  onAction={() => setTab('around')}
                />
              ) : (
                <View style={styles.list}>
                  {boardRows.map((item, index) => (
                    <StateRow key={item.state} rank={index + 1} item={item} tint={activeTint} />
                  ))}
                </View>
              )}
            </View>

            <FadeInView delay={100} duration={420}>
              <NeonSurface tint={neon.violet} style={styles.privacyCard}>
                <Ionicons name="lock-closed-outline" size={16} color={neon.violet} />
                <Text style={[styles.privacyTitle, { color: colors.text }]}>🔒 No usernames here</Text>
                <Text style={[styles.privacyText, { color: colors.textMuted }]}>
                  Rows are whole states, not people. This board uses only coarse labels and counts;
                  GPS appears only on the separate opt-in live map.
                </Text>
              </NeonSurface>
            </FadeInView>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: space.comfortable },
  stack: { gap: 16, paddingTop: space.cozy },
  tabsWrap: { marginTop: space.cozy },

  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: space.cozy },
  sectionEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4, marginBottom: 3 },
  sectionTitle: { fontSize: 18, fontWeight: '900' },
  sectionMeta: { fontSize: 12, fontWeight: '700', maxWidth: 110, textAlign: 'right' },
  sectionAction: { fontSize: 12, fontWeight: '900' },

  sourcePill: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 9, paddingVertical: 5 },
  sourcePillText: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.8 },

  hero: { padding: space.comfortable, minHeight: 170, gap: 10 },
  heroGlow: { position: 'absolute', right: -50, top: -60, width: 170, height: 170, borderRadius: 85 },
  heroGlowAlt: { position: 'absolute', left: -44, bottom: -70, width: 150, height: 150, borderRadius: 75 },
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
  rowInkSpine: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    left: 0,
    width: panel.spine,
    borderRadius: panel.spine,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroLive: { color: neon.green, fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { fontSize: 21, fontWeight: '900', lineHeight: 27 },
  heroText: { fontSize: 12.5, lineHeight: 17 },

  statRow: { flexDirection: 'row', gap: 7 },
  statCard: { flex: 1, minHeight: 78, padding: 10, gap: 3, justifyContent: 'center' },
  statValue: { fontSize: 15, fontWeight: '900', marginTop: 3 },
  statLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5, textTransform: 'uppercase' },

  roomScroll: { gap: 10, paddingRight: space.comfortable },
  roomCard: { width: 132, padding: 8, gap: 4 },
  roomCover: { width: '100%', height: 86, borderRadius: 12, overflow: 'hidden' },
  roomBadge: {
    position: 'absolute',
    top: 13,
    left: 13,
    borderRadius: radius.chip,
    backgroundColor: '#ef4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  roomBadgeText: { color: '#ffffff', fontSize: 7.5, fontWeight: '900', letterSpacing: 0.6 },
  roomTitle: { fontSize: 12.5, fontWeight: '900', lineHeight: 15, marginTop: 4 },
  roomMeta: { fontSize: 11, fontWeight: '700' },

  list: { gap: 9 },
  row: { borderRadius: radius.card },
  rowSurface: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10 },
  rank: { width: 20, fontSize: 13, fontWeight: '900', textAlign: 'center' },
  rowCover: { width: 42, height: 58, borderRadius: 10, overflow: 'hidden' },
  rowTitle: { fontSize: 12.5, fontWeight: '900', lineHeight: 16 },
  rowMeta: { fontSize: 12, fontWeight: '700', marginTop: 3 },
  meter: { height: 3, borderRadius: 2, marginTop: 7, overflow: 'hidden' },
  meterFill: { height: 3, borderRadius: 2 },

  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  stateRank: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stateRankText: { fontSize: 14, fontWeight: '900' },
  stateName: { fontSize: 13, fontWeight: '900' },
  stateMeta: { fontSize: 12, marginTop: 3 },

  liveCard: { padding: space.comfortable, gap: 10 },
  liveTitleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  liveTitleChip: {
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 9,
    paddingVertical: 6,
    maxWidth: '48%',
  },
  liveTitleText: { fontSize: 11.5, fontWeight: '800' },
  liveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.chip,
    minHeight: 42,
  },
  liveButtonText: { fontSize: 12.5, fontWeight: '900' },

  formCard: { padding: space.comfortable, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  note: { fontSize: 12.5, lineHeight: 16 },
  formRow: { flexDirection: 'row', gap: 9 },
  field: { flex: 1, gap: 5 },
  fieldLabel: { fontSize: 8.5, fontWeight: '900', letterSpacing: 0.9 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, minHeight: 42, fontSize: 12 },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.chip,
    minHeight: 42,
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '900' },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: radius.chip,
    minHeight: 40,
    marginTop: 8,
  },
  secondaryButtonText: { fontSize: 12, fontWeight: '900' },

  checkInCard: { padding: space.comfortable, gap: 10 },
  checkInBlock: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  checkInTitle: { fontSize: 12.5, fontWeight: '900' },
  checkInMeta: { fontSize: 12 },
  searchInput: { marginTop: 2 },
  inlineError: { fontSize: 12.5, lineHeight: 15 },
  inlineSuccess: { fontSize: 12.5, lineHeight: 15 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 7 },
  resultCover: { width: 34, height: 46, borderRadius: 8, overflow: 'hidden' },
  resultTitle: { fontSize: 12.5, fontWeight: '800', lineHeight: 15 },
  resultMeta: { fontSize: 11.5, marginTop: 3 },
  resultAction: { fontSize: 12.5, fontWeight: '900' },

  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  areaIndex: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(neon.cyan, 0.12) },
  areaIndexText: { fontSize: 12, fontWeight: '900' },
  areaName: { fontSize: 12, fontWeight: '900' },
  areaMeta: { fontSize: 12, marginTop: 3 },

  boardIntro: { padding: space.comfortable, gap: 9 },

  privacyCard: { padding: space.comfortable, gap: 6 },
  privacyTitle: { fontSize: 14, fontWeight: '900', marginTop: 2 },
  privacyText: { fontSize: 12, lineHeight: 17 },

  noticeCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12 },
  noticeText: { flex: 1, fontSize: 12.5, lineHeight: 16 },

  emptyCard: { padding: space.comfortable, alignItems: 'center', gap: 8 },
  emptyIcon: { width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyEmoji: { fontSize: 24 },
  emptyTitle: { fontSize: 15, fontWeight: '900', textAlign: 'center' },
  emptyText: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  emptyButton: { borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 16, paddingVertical: 9, marginTop: 4 },
  emptyButtonText: { fontSize: 12, fontWeight: '900' },

  loadingCard: { padding: space.comfortable, alignItems: 'center', gap: 7 },
  loadingText: { fontSize: 12, marginTop: 4 },
  loadingLine: { width: '100%', height: 9, borderRadius: 5, marginTop: 6 },
  loadingLineShort: { width: '62%', height: 9, borderRadius: 5 },
});
