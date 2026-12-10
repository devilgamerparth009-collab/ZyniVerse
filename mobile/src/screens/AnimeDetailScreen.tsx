import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  Alert,
  Animated,
  Modal,
  Linking,
  TouchableOpacity,
  Image,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { WebView } from 'react-native-webview';
import Reanimated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useTabBarMetrics } from '../hooks/useTabBarHeight';
import { colors, themed, spacing, fontSize, borderRadius } from '../theme';
import { alpha } from '../theme/cinematic';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import PosterShade from '../components/cinematic/PosterShade';
import NeonSurface from '../components/cinematic/NeonSurface';
import GlassPanel from '../components/cinematic/GlassPanel';
import CountUp from '../components/cinematic/CountUp';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useAnime } from '../hooks/useAnime';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorView from '../components/ErrorView';
import FillerProgress from '../components/FillerProgress';
import RatingSelector from '../components/RatingSelector';
import SafeImage from '../components/SafeImage';
import AdBanner from '../components/AdBanner';
import { formatScore, getScoreColor, LIST_STATUS_LABEL } from '../utils/helpers';
import { api, getCurrentUser } from '../services/api';
import {
  Anime,
  AnimeDate,
  AnimeDubStatusResponse,
  CharacterEdge,
  FillerData,
  IndianDubRole,
  ListStatus,
  ReviewItem,
  WatchlistItem,
} from '../types';
import { DubLanguage, getPreferredDubLanguage } from '../services/prefs';
import { maybePromptForReview } from '../services/reviewPrompt';
import { shareAnime } from '../services/share';

const STATUS_OPTIONS: ListStatus[] = ['CURRENT', 'COMPLETED', 'PLANNING', 'PAUSED', 'DROPPED', 'REWATCHING'];

const DUB_LANGUAGE_KEYS = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Malayalam',
  'Bengali',
] as const;

type DubLanguageLabel = (typeof DUB_LANGUAGE_KEYS)[number];

const DUB_LANGUAGE_COLORS: Record<DubLanguageLabel, string> = {
  English: '#22d3ee',
  Hindi: '#f97316',
  Tamil: '#dc2626',
  Telugu: '#2563eb',
  Malayalam: '#14b8a6',
  Bengali: '#a3e635',
};

/** Streaming platform brands. Shows a real favicon/logo when possible, with text fallback. */
const WATCH_BRANDS: { match: RegExp; mark: string; color: string; name?: string; domain?: string }[] = [
  { match: /crunchyroll/i, mark: 'CR', color: '#F47521', name: 'Crunchyroll', domain: 'crunchyroll.com' },
  { match: /netflix/i, mark: 'N', color: '#E50914', name: 'Netflix', domain: 'netflix.com' },
  { match: /prime|amazon/i, mark: 'PV', color: '#00A8E1', name: 'Prime Video', domain: 'primevideo.com' },
  { match: /disney|hotstar|jio/i, mark: 'D+', color: '#1F80E0', name: 'Disney+ Hotstar', domain: 'hotstar.com' },
  { match: /youtube/i, mark: 'YT', color: '#FF0033', name: 'YouTube', domain: 'youtube.com' },
  { match: /hulu/i, mark: 'H', color: '#1CE783', name: 'Hulu', domain: 'hulu.com' },
  { match: /hidive/i, mark: 'HD', color: '#00BAFF', name: 'HIDIVE', domain: 'hidive.com' },
  { match: /sony.?liv|\bliv\b/i, mark: 'LIV', color: '#7C3AED', name: 'SonyLIV', domain: 'sonyliv.com' },
  { match: /zee5|\bzee\b/i, mark: 'Z5', color: '#8B5CF6', name: 'ZEE5', domain: 'zee5.com' },
  { match: /bilibili/i, mark: 'Bili', color: '#00A1D6', name: 'Bilibili', domain: 'bilibili.tv' },
  { match: /apple\s*tv/i, mark: 'TV', color: '#d8dde5', name: 'Apple TV+', domain: 'tv.apple.com' },
  { match: /max|hbo/i, mark: 'MAX', color: '#B197FC', name: 'Max', domain: 'max.com' },
  { match: /muse/i, mark: 'M', color: '#FF4D78', name: 'Muse Asia', domain: 'youtube.com' },
  { match: /aniwatch|hianime|zoro/i, mark: 'Hi', color: '#7c6cff', name: 'HiAnime', domain: 'hianime.to' },
  { match: /tubi/i, mark: 'T', color: '#F6871F', name: 'Tubi', domain: 'tubitv.com' },
  { match: /iqiyi/i, mark: 'iQ', color: '#00B837', name: 'iQIYI', domain: 'iq.com' },
];

function watchBrand(site: string, url?: string) {
  const rawName = site.trim() || 'Watch';
  const match = WATCH_BRANDS.find((brand) => brand.match.test(rawName));
  let domain = match?.domain;
  if (!domain && url) {
    try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  }
  const logoUri = domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
    : undefined;
  if (match) return { mark: match.mark, color: match.color, name: match.name || rawName, logoUri };
  const mark = rawName.replace(/[^a-z0-9 ]/gi, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || 'W';
  return { mark, color: '', name: rawName, logoUri };
}

function WatchLogo({ logoUri, mark, tint }: { logoUri?: string; mark: string; tint: string }) {
  const [failed, setFailed] = useState(false);
  if (logoUri && !failed) {
    return (
      <Image
        source={{ uri: logoUri }}
        style={styles.watchLogoImg}
        resizeMode="contain"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <Text style={[styles.watchIconText, { color: tint, fontSize: mark.length > 2 ? 9 : mark.length > 1 ? 11 : 15 }]}>
      {mark}
    </Text>
  );
}

function dateLabel(value?: AnimeDate | null): string {
  if (!value?.year) return '—';
  // Missing month/day stay missing. Never invent 01 just to fill a format.
  const day = value.day ? `${String(value.day).padStart(2, '0')}/` : '';
  const month = value.month ? `${String(value.month).padStart(2, '0')}/` : '';
  return `${day}${month}${value.year}`;
}

function mediaTitle(media?: Pick<Anime, 'title'> | null): string {
  return media?.title?.english || media?.title?.romaji || media?.title?.userPreferred || 'Untitled';
}

function titleCase(value?: string | null): string {
  const text = (value || '').replace(/_/g, ' ').trim().toLowerCase();
  if (!text) return 'Unknown';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function cleanDescription(html?: string | null): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function httpsLink(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const raw = value.trim();
  if (!/^https:\/\//i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? raw : null;
  } catch {
    return null;
  }
}

function Section({
  title,
  accent,
  delay = 0,
  accessory,
  children,
}: {
  title: string;
  accent: string;
  delay?: number;
  accessory?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <FadeInView delay={delay} style={styles.section}>
      <NeonSurface tint={accent} style={[styles.sectionPanel, { borderColor: alpha(accent, 0.22) }]}>
        <View pointerEvents="none" style={[styles.sectionHairline, { backgroundColor: alpha(accent, 0.5) }]} />
        <View style={styles.sectionPanelInner}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleCluster}>
              <View style={[styles.sectionAccent, { backgroundColor: accent }]} />
              <Text style={styles.sectionTitle}>{title}</Text>
            </View>
            {accessory}
          </View>
          <View style={styles.sectionBody}>{children}</View>
        </View>
      </NeonSurface>
    </FadeInView>
  );
}

/** Soft neon frame for featured cards; completely still under reduce-motion. */
function GlowFrame({
  active,
  color,
  style,
  children,
}: {
  active?: boolean;
  color: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!active || reducedMotion) {
      pulse.setValue(reducedMotion ? 0.5 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true, isInteraction: false }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, useNativeDriver: true, isInteraction: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse, reducedMotion]);

  return (
    <Animated.View
      style={[
        style,
        {
          shadowColor: color,
          shadowOpacity: active ? 0.18 : 0,
          shadowRadius: 14,
          elevation: active ? 8 : 0,
        },
      ]}
    >
      {/* Glow breathes through a native-driven overlay instead of a JS shadow. */}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          {
            backgroundColor: color,
            borderRadius: 18,
            opacity: active ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.04, 0.15] }) : 0,
          },
        ]}
      />
      {children}
    </Animated.View>
  );
}

function MediaPosterCard({
  media,
  accent,
  featured,
  rank,
  onPress,
}: {
  media: Anime;
  accent: string;
  featured?: boolean;
  rank?: string;
  onPress: () => void;
}) {
  const cardTitle = mediaTitle(media);
  const posterUri = media.coverImage?.large || media.coverImage?.medium || media.coverImage?.extraLarge;
  const score = media.averageScore || media.meanScore || 0;
  return (
    <GlowFrame active={featured} color={accent} style={styles.mediaGlow}>
      <PressableScale
        style={[styles.mediaCard, featured && styles.mediaCardFeatured]}
        onPress={onPress}
        accessibilityLabel={`Open ${cardTitle}`}
      >
        <SafeImage
          uri={posterUri}
          fallbackLabel={cardTitle}
          style={styles.mediaPoster}
          accessibilityLabel={cardTitle}
        />
        {score > 0 ? (
          <View style={[styles.mediaScoreBadge, { backgroundColor: getScoreColor(score) }]}>
            <Text style={styles.mediaScoreText}>★ {Math.round(score / 10)}</Text>
          </View>
        ) : null}
        {rank ? <View style={[styles.mediaRankBadge, { backgroundColor: accent }]}><Text style={styles.mediaRankText}>{rank}</Text></View> : null}
        <Text style={styles.mediaName} numberOfLines={2}>{cardTitle}</Text>
        <Text style={styles.mediaMeta} numberOfLines={1}>
          {[media.format?.replace(/_/g, ' '), media.episodes ? `${media.episodes} eps` : null]
            .filter(Boolean)
            .join(' · ') || 'View details'}
        </Text>
      </PressableScale>
    </GlowFrame>
  );
}

function PersonCard({
  name,
  subtitle,
  image,
  accent,
  badge,
  onPress,
}: {
  name: string;
  subtitle?: string | null;
  image?: string | null;
  accent: string;
  badge?: string | null;
  onPress?: () => void;
}) {
  return (
    <PressableScale style={styles.personCard} onPress={onPress} accessibilityLabel={name} disabled={!onPress}>
      <SafeImage uri={image} fallbackLabel={name} style={[styles.personImage, { borderColor: `${accent}66` }]} />
      {badge ? (
        <View style={[styles.personBadge, { backgroundColor: accent }]}>
          <Text style={styles.personBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={styles.personName} numberOfLines={2}>{name}</Text>
      {subtitle ? <Text style={styles.personSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
    </PressableScale>
  );
}

function DistributionBar({
  label,
  value,
  max,
  color,
  detail,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  detail?: string | null;
}) {
  const reducedMotion = useReducedMotion();
  const width = useRef(new Animated.Value(0)).current;
  const pct = max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0;

  useEffect(() => {
    if (reducedMotion) {
      width.setValue(pct);
      return;
    }
    Animated.timing(width, { toValue: pct, duration: 650, useNativeDriver: false }).start();
  }, [pct, reducedMotion, width]);

  return (
    <View style={styles.distRow}>
      <Text style={styles.distLabel}>{label}</Text>
      <View style={styles.distTrack}>
        <Animated.View
          style={[
            styles.distFill,
            {
              backgroundColor: color,
              width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
            },
          ]}
        />
      </View>
      <Text style={styles.distValue}>{detail || value.toLocaleString()}</Text>
    </View>
  );
}

function DubRow({
  label,
  available,
  pending,
  color,
  preferred,
}: {
  label: string;
  available: boolean;
  pending: boolean;
  color: string;
  preferred: boolean;
}) {
  const state = pending ? 'soon' : available ? '✓' : '✕';
  const active = pending || available;
  return (
    <View
      style={[
        styles.dubBadge,
        {
          borderColor: active ? color : colors.border,
          backgroundColor: preferred && available ? `${color}22` : 'transparent',
        },
      ]}
    >
      <Text style={[styles.dubText, { color: active ? color : colors.textDim }]}>
        {label} {state}
        {preferred && available ? ' · preferred' : ''}
      </Text>
    </View>
  );
}

export default function AnimeDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { tabBarHeight } = useTabBarMetrics();
  const { colors, isLaunch } = useTheme();
  const primaryAccent = isLaunch ? '#22d3ee' : colors.primary;
  const id: number = route.params?.id;
  const { data: anime, loading, error, refetch } = useAnime(id);
  const reducedMotion = useReducedMotion();

  // Scroll-linked hero: the banner drifts slower than the page and the badge
  // row fades as you read, so the top of the screen feels alive without any
  // looping animation competing with the copy.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const heroImageStyle = useAnimatedStyle(() => {
    const y = Math.max(0, scrollY.value);
    return {
      transform: [
        { translateY: reducedMotion ? 0 : interpolate(y, [0, 280], [0, 96], Extrapolation.CLAMP) },
        {
          scale: reducedMotion
            ? 1.05
            : interpolate(y, [-140, 0, 320], [1.14, 1.05, 1], Extrapolation.CLAMP),
        },
      ],
    };
  });
  const heroBadgeStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion
      ? 1
      : interpolate(scrollY.value, [0, 150], [1, 0], Extrapolation.CLAMP),
  }));

  const [loggedIn, setLoggedIn] = useState(false);
  const [entry, setEntry] = useState<WatchlistItem | null>(null);
  const [listBusy, setListBusy] = useState(false);
  const [characters, setCharacters] = useState<CharacterEdge[]>([]);
  const [languageStatus, setLanguageStatus] = useState<AnimeDubStatusResponse | null>(null);
  const [filler, setFiller] = useState<FillerData | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [preferredDub, setPreferredDub] = useState<DubLanguage | null>(null);
  const [dubCast, setDubCast] = useState<IndianDubRole[]>([]);
  const [liked, setLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [trailerVisible, setTrailerVisible] = useState(false);

  const [reviewRating, setReviewRating] = useState(8);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const malId = anime?.idMal || anime?.malId || undefined;
  const title =
    anime?.title?.english || anime?.title?.romaji || anime?.title?.userPreferred || 'Anime';
  // Alternate titles are sent to the shared filler API so a title-only fallback
  // can still find a guide when ids differ between catalogues.
  const fillerAliases = useMemo(
    () =>
      [anime?.title?.romaji, anime?.title?.english, anime?.title?.native, anime?.title?.userPreferred]
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0),
    [anime]
  );
  const poster =
    anime?.coverImage?.extraLarge || anime?.coverImage?.large || anime?.coverImage?.medium;
  const totalEpisodes = anime?.episodes || 0;

  const loadEntry = useCallback(async () => {
    const user = await getCurrentUser().catch(() => null);
    setLoggedIn(!!user);
    if (!user) {
      setEntry(null);
      return;
    }
    try {
      const items = await api.watchlist.get();
      setEntry(items.find((i) => i.mediaId === id) || null);
    } catch {
      setEntry(null);
    }
  }, [id]);

  useEffect(() => {
    loadEntry();
    getPreferredDubLanguage().then(setPreferredDub).catch(() => {});
  }, [loadEntry]);

  // Real like/follow state from the shared follow records.
  useEffect(() => {
    if (!loggedIn) {
      setLiked(false);
      return;
    }
    api.anime.followIds().then((ids) => setLiked(ids.includes(id))).catch(() => {});
  }, [id, loggedIn]);

  useEffect(() => {
    api.characters(id, 1).then((res) => setCharacters(res.edges.slice(0, 18))).catch(() => {});
    api.reviews.list(id).then(setReviews).catch(() => {});
    api.anime.dubCast(id).then(setDubCast).catch(() => setDubCast([]));
  }, [id]);

  useEffect(() => {
    if (!anime) return;
    // Pass every identifier we know so the shared API can try strict ids,
    // then alternate ids, then normalised title/alias matching.
    api.filler
      .get({ anilistId: id, malId, title, aliases: fillerAliases })
      .then(setFiller)
      .catch(() => setFiller(null));
  }, [id, anime, title, malId, fillerAliases]);

  // One public status check gives verified dub languages and a separate
  // coming-soon list. No generic subtitle-status endpoint exists, so none is
  // invented here.
  useEffect(() => {
    if (!anime) return;
    if (!malId) {
      setLanguageStatus(null);
      return;
    }
    api.dubStatus
      .check({ malId, anilistId: id, titles: fillerAliases.slice(0, 3) })
      .then(setLanguageStatus)
      .catch(() => setLanguageStatus(null));
  }, [anime, id, malId, fillerAliases]);

  const setStatus = async (status: ListStatus) => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (listBusy) return;
    setListBusy(true);
    try {
      await api.watchlist.add({
        mediaId: id,
        status,
        type: anime?.type === 'MANGA' ? 'MANGA' : 'ANIME',
        mediaTitle: title,
        mediaImage: poster || undefined,
      });
      // Keep the local row optimistic instead of re-fetching the whole list —
      // the old full reload made every chip tap feel slow.
      setEntry((current) => ({
        mediaId: id,
        type: anime?.type === 'MANGA' ? 'MANGA' : 'ANIME',
        status,
        progress: current?.progress || 0,
        total: current?.total || totalEpisodes,
        score: current?.score ?? null,
      }));
      void maybePromptForReview('list');
    } catch (e: any) {
      Alert.alert('Could not update list', e?.message || 'Please try again.');
    } finally {
      setListBusy(false);
    }
  };

  const removeEntry = async () => {
    if (listBusy) return;
    setListBusy(true);
    try {
      await api.watchlist.remove(id);
      setEntry(null);
    } catch (e: any) {
      Alert.alert('Could not remove', e?.message || 'Please try again.');
    } finally {
      setListBusy(false);
    }
  };

  const changeProgress = async (delta: number) => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (!entry || listBusy) return;
    const max = entry.total || totalEpisodes || 0;
    const next = Math.max(0, Math.min(max > 0 ? max : 9999, (entry.progress || 0) + delta));
    if (next === entry.progress) return;
    setListBusy(true);
    const previous = entry;
    setEntry({ ...entry, progress: next });
    try {
      await api.watchlist.edit({ mediaId: id, progress: next, total: max || undefined });
      if (delta > 0) {
        await api.track.episode({
          mediaId: id,
          episode: next,
          title,
          totalEpisodes: max || undefined,
        });
      }
      if (delta > 0) void maybePromptForReview('progress');
    } catch (e: any) {
      setEntry(previous);
      Alert.alert('Could not update progress', e?.message || 'Please try again.');
    } finally {
      setListBusy(false);
    }
  };

  const rate = async (score: number) => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (listBusy) return;
    setListBusy(true);
    try {
      await api.watchlist.rate(id, score, anime?.type === 'MANGA' ? 'MANGA' : 'ANIME');
      setEntry((current) => (current ? { ...current, score } : current));
      void maybePromptForReview('rate');
    } catch (e: any) {
      Alert.alert('Could not rate', e?.message || 'Please try again.');
    } finally {
      setListBusy(false);
    }
  };

  const toggleLike = async () => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (likeBusy) return;
    const next = !liked;
    setLiked(next);
    setLikeBusy(true);
    try {
      const confirmed = await api.anime.setFollow(id, next);
      setLiked(confirmed);
    } catch (e: any) {
      setLiked(!next);
      Alert.alert('Could not update like', e?.message || 'Please try again.');
    } finally {
      setLikeBusy(false);
    }
  };

  const submitReview = async () => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (submittingReview) return;
    setSubmittingReview(true);
    try {
      await api.reviews.submit({
        mediaId: id,
        rating: reviewRating,
        comment: reviewComment.trim() || undefined,
        mediaTitle: title,
        mediaImage: poster || undefined,
      });
      setReviewComment('');
      const list = await api.reviews.list(id);
      setReviews(list);
      Alert.alert('Review posted', 'Thanks for sharing your thoughts!');
    } catch (e: any) {
      Alert.alert('Could not post review', e?.message || 'Please try again.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const description = useMemo(() => cleanDescription(anime?.description), [anime?.description]);

  const studios = useMemo(() => {
    if (!anime?.studios) return [];
    const nodes = Array.isArray(anime.studios) ? anime.studios : anime.studios.nodes || [];
    return nodes.filter((s) => !!s?.name).slice(0, 8);
  }, [anime?.studios]);

  // Already present in the single detail query: no extra client API calls.
  const recs = useMemo(
    () =>
      (anime?.recommendations?.edges || [])
        .map((edge) => edge.mediaRecommendation)
        .filter((media): media is Anime => !!media?.id && media.id !== id)
        .slice(0, 12),
    [anime?.recommendations, id]
  );
  const related = useMemo(
    () =>
      (anime?.relations?.edges || [])
        .map((edge) => edge.node)
        .filter((media): media is Anime => !!media?.id)
        .slice(0, 12),
    [anime?.relations]
  );
  const staff = useMemo(() => (anime?.staff?.edges || []).slice(0, 10), [anime?.staff]);
  const visibleTags = useMemo(
    () => (anime?.tags || []).filter((tag) => !tag.isMediaSpoiler).slice(0, 12),
    [anime?.tags]
  );
  const scoreDistribution = useMemo(
    () =>
      (anime?.stats?.scoreDistribution || [])
        .filter((row) => Number(row.amount) > 0)
        .sort((a, b) => Number(b.score || 0) - Number(a.score || 0)),
    [anime?.stats]
  );
  const statusDistribution = useMemo(
    () =>
      (anime?.stats?.statusDistribution || [])
        .filter((row) => Number(row.amount) > 0)
        .sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)),
    [anime?.stats]
  );

  // Official platform links already ship in the detail payload.
  // No in-app shell is involved, and links only open after an explicit tap.
  const watchLinks = useMemo(() => {
    const byUrl = new Map<string, { site: string; url: string }>();
    for (const link of anime?.externalLinks || []) {
      if (link.type && link.type.toUpperCase() !== 'STREAMING') continue;
      const url = httpsLink(link.url);
      const site = link.site?.trim();
      if (url && site) byUrl.set(url, { site, url });
    }
    for (const episode of anime?.streamingEpisodes || []) {
      const url = httpsLink(episode.url);
      const site = episode.site?.trim();
      if (url && site) byUrl.set(url, { site, url });
    }
    return Array.from(byUrl.values()).slice(0, 8);
  }, [anime?.externalLinks, anime?.streamingEpisodes]);

  const comingSoonLanguages = languageStatus?.details?.comingSoonLanguages || [];
  const dubRows = useMemo(
    () =>
      DUB_LANGUAGE_KEYS.map((language) => {
        const lower = language.toLowerCase();
        const pending = comingSoonLanguages.some((value) => value.toLowerCase() === lower);
        const details = languageStatus?.details;
        const verified =
          language === 'English'
            ? details?.hasEnglish
            : language === 'Hindi'
              ? details?.hasHindi
              : language === 'Tamil'
                ? details?.hasTamil
                : language === 'Telugu'
                  ? details?.hasTelugu
                  : language === 'Malayalam'
                    ? details?.hasMalayalam
                    : details?.hasBengali;
        return {
          label: language,
          // Pending upstream signals are authoritative over `has_*` flags.
          available: !!verified && !pending,
          pending,
          color: DUB_LANGUAGE_COLORS[language] || primaryAccent,
          preferred: preferredDub === lower,
        };
      }),
    [comingSoonLanguages, languageStatus, preferredDub, primaryAccent]
  );

  const openMedia = useCallback(
    (media: Anime) => {
      const mediaTitleText = mediaTitle(media);
      if (media.type === 'MANGA') {
        navigation.navigate('Discover', { mode: 'manga', title: mediaTitleText, query: mediaTitleText });
      } else {
        navigation.navigate('AnimeDetail', { id: media.id, title: mediaTitleText });
      }
    },
    [navigation]
  );

  const openDiscover = useCallback(
    (mode: string, pageTitle: string, extra: Record<string, any> = {}) =>
      navigation.navigate('Discover', { mode, title: pageTitle, ...extra }),
    [navigation]
  );

  // Native where-to-watch cards use the official URLs already in the payload.
  // No in-app shell is involved and no data is sent before an explicit tap.
  const openWatchLink = useCallback(async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) await Linking.openURL(url);
      else Alert.alert('Cannot open link', 'No app is available for this streaming link.');
    } catch {
      Alert.alert('Cannot open link', 'Please try again.');
    }
  }, []);

  const trailerId = anime?.trailer?.id;
  const trailerEmbedUrl = useMemo(() => {
    if (!trailerId) return null;
    const origin = encodeURIComponent('https://www.youtube.com');
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailerId)}?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=${origin}`;
  }, [trailerId]);

  // Mirror the embedded player: a real YouTube player with a post-load play()
  // kick, so Android WebView autoplay policies do not leave a black frame.
  const trailerHtml = useMemo(() => {
    if (!trailerId || !trailerEmbedUrl) return '';
    const videoId = encodeURIComponent(trailerId);
    return `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  html, body { margin:0; padding:0; width:100%; height:100%; background:#05050a; overflow:hidden; }
  #player { position:absolute; inset:0; width:100%; height:100%; border:0; }
  iframe { position:absolute; inset:0; width:100%; height:100%; border:0; }
</style>
<script src="https://www.youtube.com/iframe_api"></script>
</head>
<body>
<div id="player"></div>
<script>
  var player = null;
  var booted = false;
  function kick() {
    if (!player) return;
    try {
      player.mute();
      player.playVideo();
      setTimeout(function () { try { player.unMute(); } catch (e) {} }, 450);
    } catch (e) {}
  }
  window.onYouTubeIframeAPIReady = function () {
    booted = true;
    player = new YT.Player('player', {
      videoId: '${videoId}',
      playerVars: { autoplay: 1, rel: 0, playsinline: 1, enablejsapi: 1, origin: 'https://www.youtube.com' },
      events: {
        onReady: kick,
        onStateChange: function (e) {
          if (e.data === YT.PlayerState.UNSTARTED) setTimeout(kick, 250);
        }
      }
    });
  };
  setTimeout(function () { if (player) kick(); }, 1600);
  setTimeout(function () {
    if (!booted) {
      document.getElementById('player').innerHTML =
        '<iframe src="${trailerEmbedUrl}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
    }
  }, 2200);
</script>
</body>
</html>`;
  }, [trailerId, trailerEmbedUrl]);

  if (loading) return <LoadingSpinner fullScreen />;
  if (error || !anime) {
    return <ErrorView message={error || 'Anime not found'} onRetry={refetch} />;
  }

  const score = anime.averageScore || anime.meanScore || 0;
  const progressPct =
    entry && (entry.total || totalEpisodes) > 0
      ? Math.min(100, (entry.progress / (entry.total || totalEpisodes)) * 100)
      : 0;
  const nextEp = anime.nextAiringEpisode;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={anime.coverImage?.color || primaryAccent} tintAlt={primaryAccent} intensity={0.8} />
      <Reanimated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: tabBarHeight + 16 }}
        showsVerticalScrollIndicator={false}
      >
      <FadeInView delay={0} offset={8}>
        <View style={styles.hero}>
          <Reanimated.View style={[StyleSheet.absoluteFill, heroImageStyle]}>
            <SafeImage
              uri={anime.bannerImage || poster}
              fallbackLabel={title}
              style={styles.heroImage}
              accessibilityLabel={title}
            />
          </Reanimated.View>
          <PosterShade tint="#140C20" opacity={0.96} start={0.16} />
          <View
            pointerEvents="none"
            style={[styles.heroEdge, { backgroundColor: alpha(anime.coverImage?.color || primaryAccent, 0.5) }]}
          />
          <Reanimated.View style={[styles.heroBadgeRow, heroBadgeStyle]}>
            <View style={styles.heroEyebrowPill}>
              <View style={[styles.heroDot, { backgroundColor: anime.coverImage?.color || primaryAccent }]} />
              <Text style={styles.heroEyebrow}>
                {(anime.format || 'ANIME').toUpperCase()}
                {anime.seasonYear ? ` · ${anime.seasonYear}` : ''}
              </Text>
            </View>
            {score > 0 ? (
              <View style={[styles.heroScorePill, { borderColor: alpha(getScoreColor(score), 0.65) }]}>
                <Text style={[styles.heroScoreText, { color: getScoreColor(score) }]}>
                  ★ {(score / 10).toFixed(1)}
                </Text>
              </View>
            ) : null}
          </Reanimated.View>
        </View>
      </FadeInView>

      <FadeInView style={styles.headerCard} delay={70} offset={10}>
        <SafeImage
          uri={poster}
          fallbackLabel={title}
          style={styles.poster}
          accessibilityLabel={title}
        />
        <GlassPanel
          tint={primaryAccent}
          depth={2}
          shimmer={!reducedMotion}
          style={styles.headerInfo}
        >
          <Text style={styles.title}>{title}</Text>
          <View style={styles.metaRow}>
            {anime.format ? <Text style={styles.metaChip}>{anime.format}</Text> : null}
            {anime.seasonYear ? <Text style={styles.metaText}>{anime.seasonYear}</Text> : null}
            {anime.episodes ? <Text style={styles.metaText}>{anime.episodes} eps</Text> : null}
            {anime.status ? (
              <Text style={styles.metaText}>{anime.status.replace(/_/g, ' ')}</Text>
            ) : null}
          </View>
          <View style={styles.scoreRow}>
            <View style={[styles.scoreBadge, { backgroundColor: getScoreColor(score) }]}>
              {score > 0 ? (
                <CountUp
                  value={score / 10}
                  decimals={1}
                  prefix="★ "
                  style={styles.scoreBadgeText}
                />
              ) : (
                <Text style={styles.scoreBadgeText}>★ --</Text>
              )}
            </View>
            {anime.popularity ? (
              <Text style={styles.popularity}>{anime.popularity.toLocaleString()} members</Text>
            ) : null}
            {anime.favourites ? (
              <Text style={styles.popularity}>♥ {anime.favourites.toLocaleString()} favorites</Text>
            ) : null}
          </View>
          {nextEp ? (
            <Text style={styles.nextEp}>
              Next: Episode {nextEp.episode} ·{' '}
              {new Date(nextEp.airingAt * 1000).toLocaleString(undefined, {
                weekday: 'short',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </Text>
          ) : null}
        </GlassPanel>
      </FadeInView>

      <FadeInView style={styles.shareRow} delay={120} offset={8}>
        <PressableScale
          style={[
            styles.shareButton,
            styles.likeButton,
            {
              borderColor: liked ? '#ff4d78' : `${primaryAccent}66`,
              backgroundColor: liked ? 'rgba(255,77,120,0.16)' : 'transparent',
            },
          ]}
          onPress={toggleLike}
          disabled={likeBusy}
          accessibilityLabel={liked ? 'Unlike this anime' : 'Like this anime'}
        >
          <Text style={[styles.shareButtonText, { color: liked ? '#ff4d78' : primaryAccent }]}>
            {liked ? '♥ Liked' : '♡ Like'}
          </Text>
        </PressableScale>
        <PressableScale
          style={[styles.shareButton, { borderColor: `${primaryAccent}66` }]}
          onPress={() => void shareAnime(id, title)}
          accessibilityLabel="Share this anime"
        >
          <Text style={[styles.shareButtonText, { color: primaryAccent }]}>↗ Share</Text>
        </PressableScale>
      </FadeInView>

      <Section title="Quick Stats" accent={primaryAccent} delay={150}>
        <View style={styles.statGrid}>
          {anime.rankings?.[0]?.rank ? (
            <View style={styles.statTile}>
              <Text style={styles.statValue}>#{anime.rankings[0].rank}</Text>
              <Text style={styles.statLabel}>Top ranked</Text>
            </View>
          ) : null}
          <View style={styles.statTile}>
            {score > 0 ? (
              <CountUp value={score / 10} decimals={1} style={styles.statValue} />
            ) : (
              <Text style={styles.statValue}>--</Text>
            )}
            <Text style={styles.statLabel}>Mean score</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={styles.statValue}>{(anime.popularity || 0).toLocaleString()}</Text>
            <Text style={styles.statLabel}>Members</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={styles.statValue}>{(anime.favourites || 0).toLocaleString()}</Text>
            <Text style={styles.statLabel}>Favorites</Text>
          </View>
        </View>
      </Section>

      {trailerEmbedUrl ? (
        <Section title="Trailer" accent={primaryAccent} delay={190}>
          <GlowFrame active color={primaryAccent} style={styles.trailerGlow}>
            <PressableScale
              style={styles.trailerCard}
              onPress={() => setTrailerVisible(true)}
              accessibilityLabel={`Play ${title} trailer`}
            >
              {anime.trailer?.thumbnail ? (
                <SafeImage
                  uri={anime.trailer.thumbnail}
                  fallbackLabel="▶"
                  style={styles.trailerThumb}
                  accessibilityLabel="Trailer thumbnail"
                />
              ) : (
                <View style={[styles.trailerThumb, styles.trailerFallback]}>
                  <Text style={styles.trailerFallbackText}>▶</Text>
                </View>
              )}
              <View style={styles.trailerCopy}>
                <Text style={styles.trailerTitle}>Watch trailer</Text>
                <Text style={styles.trailerSub}>Tap to play · full-screen player</Text>
              </View>
              <Text style={styles.trailerArrow}>▶</Text>
            </PressableScale>
          </GlowFrame>
        </Section>
      ) : null}

      <Section title="Where to Watch" accent={primaryAccent} delay={230}>
        {watchLinks.length > 0 ? (
          <View style={styles.watchWrap}>
            {watchLinks.map((link) => {
              const brand = watchBrand(link.site, link.url);
              const tint = brand.color || primaryAccent;
              return (
                <PressableScale
                  key={link.url}
                  style={[styles.watchCard, { borderColor: alpha(tint, 0.22), backgroundColor: alpha(tint, 0.06) }]}
                  onPress={() => void openWatchLink(link.url)}
                  accessibilityLabel={`Open ${brand.name}`}
                >
                  <View
                    style={[
                      styles.watchIcon,
                      {
                        backgroundColor: alpha(tint, 0.14),
                        borderColor: alpha(tint, 0.35),
                        shadowColor: tint,
                      },
                    ]}
                  >
                    <WatchLogo logoUri={brand.logoUri} mark={brand.mark} tint={tint} />
                  </View>
                  <View style={styles.guideCopy}>
                    <Text style={styles.guideTitle}>{brand.name}</Text>
                    <Text style={styles.guideSub}>Opens the official platform on tap</Text>
                  </View>
                  <View style={[styles.watchArrow, { backgroundColor: alpha(tint, 0.14) }]}>
                    <Text style={[styles.guideCta, { color: tint }]}>↗</Text>
                  </View>
                </PressableScale>
              );
            })}
          </View>
        ) : (
          <Text style={styles.mutedText}>No verified streaming links yet.</Text>
        )}
      </Section>

      <Section title="Your List" accent={primaryAccent} delay={270}>
        {!loggedIn ? (
          <PressableScale style={styles.signInPrompt} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.signInPromptText}>Sign in to track this anime →</Text>
          </PressableScale>
        ) : (
          <View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.statusScroll}
            >
              {STATUS_OPTIONS.map((status) => {
                const active = entry?.status === status;
                return (
                  <PressableScale
                    key={status}
                    style={[styles.statusChip, active && styles.statusChipActive]}
                    onPress={() => setStatus(status)}
                    disabled={listBusy}
                  >
                    <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>
                      {LIST_STATUS_LABEL[status]}
                    </Text>
                  </PressableScale>
                );
              })}
            </ScrollView>

            {entry ? (
              <View style={styles.trackerCard}>
                <View style={styles.trackerHeader}>
                  <Text style={styles.trackerLabel}>
                    Progress · {entry.progress}
                    {entry.total ? ` / ${entry.total}` : ''}
                  </Text>
                  <PressableScale onPress={removeEntry} disabled={listBusy}>
                    <Text style={styles.removeText}>Remove</Text>
                  </PressableScale>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: primaryAccent }]} />
                </View>
                <View style={styles.progressActions}>
                  <PressableScale
                    style={styles.progressButton}
                    onPress={() => changeProgress(-1)}
                    disabled={listBusy || entry.progress <= 0}
                  >
                    <Text style={styles.progressButtonText}>−1</Text>
                  </PressableScale>
                  <PressableScale
                    style={[styles.progressButton, styles.progressButtonPrimary, { backgroundColor: primaryAccent, borderColor: primaryAccent }]}
                    onPress={() => changeProgress(1)}
                    disabled={listBusy}
                  >
                    <Text style={[styles.progressButtonText, styles.progressButtonTextPrimary]}>
                      +1 Episode
                    </Text>
                  </PressableScale>
                </View>

                <RatingSelector
                  value={entry.score || 0}
                  onChange={rate}
                  tint={primaryAccent}
                  disabled={listBusy}
                  label="Your rating"
                />
              </View>
            ) : (
              <Text style={styles.mutedText}>
                Pick a status above to add this to your list.
              </Text>
            )}
          </View>
        )}
      </Section>

      {description ? (
        <Section title="Synopsis" accent={primaryAccent} delay={310}>
          <View style={[styles.synopsisPanel, { borderLeftColor: primaryAccent }]}>
            <Text style={[styles.synopsisEyebrow, { color: primaryAccent }]}>THE STORY</Text>
            <Text style={styles.description}>{description}</Text>
          </View>
        </Section>
      ) : null}

      {anime.genres && anime.genres.length > 0 ? (
        <Section title="Genres" accent={primaryAccent} delay={340}>
          <View style={styles.genreWrap}>
            {anime.genres.map((genre) => (
              <PressableScale
                key={genre}
                style={styles.genreChip}
                onPress={() => navigation.navigate('Browse', { genre, title: genre })}
              >
                <Text style={styles.genreText}>{genre}</Text>
              </PressableScale>
            ))}
          </View>
        </Section>
      ) : null}

      {studios.length > 0 ? (
        <Section title="Studios" accent={primaryAccent} delay={370}>
          <View style={styles.genreWrap}>
            {studios.map((studio) => (
              <PressableScale
                key={studio.id || studio.name}
                style={[styles.genreChip, styles.studioChip]}
                onPress={() => openDiscover('studios', studio.name, { query: studio.name })}
              >
                <Text style={styles.studioMark}>◆</Text>
                <Text style={styles.genreText}>{studio.name}</Text>
              </PressableScale>
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Details" accent={primaryAccent} delay={400}>
        <View style={styles.detailGrid}>
          {[
            ['Format', anime.format?.replace(/_/g, ' ')],
            ['Medium', anime.source?.replace(/_/g, ' ')],
            ['Country', anime.countryOfOrigin],
            ['Episode length', anime.duration ? `${anime.duration} min` : null],
            ['Aired', dateLabel(anime.startDate)],
            ['Ended', dateLabel(anime.endDate)],
            anime.isLicensed != null ? ['Licensed', anime.isLicensed ? 'Yes' : 'No'] : null,
          ]
            .filter((row): row is [string, string] => Array.isArray(row) && !!row[1])
            .map(([label, value]) => (
              <View key={label} style={styles.detailTile}>
                <Text style={styles.detailLabel}>{label}</Text>
                <Text style={styles.detailValue}>{value}</Text>
              </View>
            ))}
        </View>
      </Section>

      {anime.rankings && anime.rankings.length > 0 ? (
        <Section title="Rankings" accent={primaryAccent} delay={430}>
          <View style={styles.genreWrap}>
            {anime.rankings.slice(0, 6).map((ranking, index) => (
              <View
                key={`${ranking.id || 'ranking'}_${index}`}
                style={[styles.rankChip, index === 0 && { borderColor: `${primaryAccent}88` }]}
              >
                <Text style={[styles.rankText, index === 0 && { color: primaryAccent }]}>
                  #{ranking.rank} · {ranking.context || ranking.type?.replace(/_/g, ' ') || 'Ranked'}
                </Text>
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {visibleTags.length > 0 ? (
        <Section title="Tags" accent={primaryAccent} delay={460}>
          <View style={styles.genreWrap}>
            {visibleTags.map((tag) => (
              <PressableScale
                key={tag.id}
                style={[styles.genreChip, styles.tagChip]}
                onPress={() => navigation.navigate('Discover', { mode: 'tag-media', title: tag.name, tag: tag.name })}
              >
                <Text style={[styles.genreText, { color: colors.textMuted }]}>#{tag.name}</Text>
              </PressableScale>
            ))}
          </View>
        </Section>
      ) : null}

      <Section title="Explore more" accent={primaryAccent} delay={490}>
        <View style={styles.actionGrid}>
          <PressableScale
            style={styles.actionCard}
            onPress={() =>
              navigation.navigate('FillerGuide', {
                id: anime.id,
                title,
                image: poster,
                malId,
                aliases: fillerAliases,
              })
            }
          >
            <Text style={[styles.actionIcon, { color: primaryAccent }]}>✦</Text>
            <Text style={styles.actionLabel}>Filler guide</Text>
          </PressableScale>
          <PressableScale
            style={styles.actionCard}
            onPress={() => openDiscover('watch-order', 'Watch order library', { query: title })}
          >
            <Text style={[styles.actionIcon, { color: primaryAccent }]}>◎</Text>
            <Text style={styles.actionLabel}>Watch order</Text>
          </PressableScale>
          <PressableScale
            style={styles.actionCard}
            onPress={() =>
              openDiscover('semantic', 'More like this', {
                query: anime.genres?.[0] || title,
              })
            }
          >
            <Text style={[styles.actionIcon, { color: primaryAccent }]}>✧</Text>
            <Text style={styles.actionLabel}>More like this</Text>
          </PressableScale>
        </View>
      </Section>

      {filler && filler.episodes.length > 0 && filler.totalFillers > 0 ? (
        <Section
          title="Filler"
          accent={primaryAccent}
          delay={520}
          accessory={
            <PressableScale
              onPress={() =>
                navigation.navigate('FillerGuide', {
                  id: anime.id,
                  title,
                  image: poster,
                  malId,
                  aliases: fillerAliases,
                })
              }
            >
              <Text style={styles.seeAll}>Full guide →</Text>
            </PressableScale>
          }
        >
          <FillerProgress
            totalEpisodes={filler.totalEpisodes}
            totalFillers={filler.totalFillers}
            fillerPercentage={filler.fillerPercentage}
          />
        </Section>
      ) : null}

      {related.length > 0 ? (
        <Section title="Related Titles" accent={primaryAccent} delay={550}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mediaScroll}
          >
            {related.map((media, index) => (
              <MediaPosterCard
                key={`${media.type}_${media.id}`}
                media={media}
                accent={primaryAccent}
                featured={index === 0}
                onPress={() => openMedia(media)}
              />
            ))}
          </ScrollView>
        </Section>
      ) : null}

      {staff.length > 0 ? (
        <Section title="Staff" accent={primaryAccent} delay={580}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.personScroll}
          >
            {staff.map((edge, index) => {
              const staffName = edge.node.name?.full || edge.node.name?.native || 'Staff';
              return (
                <PersonCard
                  key={`${edge.node.id}_${index}`}
                  name={staffName}
                  subtitle={edge.role || edge.node.languageV2}
                  image={edge.node.image?.large || edge.node.image?.medium}
                  accent={primaryAccent}
                  badge={index === 0 ? 'KEY' : null}
                  onPress={() => openDiscover('staff', staffName, { query: staffName })}
                />
              );
            })}
          </ScrollView>
        </Section>
      ) : null}

      <Section title="Indian Dub Cast" accent={primaryAccent} delay={610}>
        {dubCast.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.personScroll}
          >
            {dubCast.map((role, index) => (
              <PersonCard
                key={`${role.actor.id}_${role.characterName}_${role.language}_${index}`}
                name={role.actor.name}
                subtitle={`${role.characterName} · ${titleCase(role.roleType)}`}
                image={role.actor.image}
                accent={DUB_LANGUAGE_COLORS[role.language as DubLanguageLabel] || primaryAccent}
                badge={role.language}
                onPress={() =>
                  openDiscover('voice-actors', role.actor.name, { query: role.actor.name })
                }
              />
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.mutedText}>No verified Indian dub cast in our data yet.</Text>
        )}
      </Section>

      <Section title="Dub Availability" accent={primaryAccent} delay={640}>
        <View style={styles.dubWrap}>
          {dubRows.map((row) => (
            <DubRow
              key={row.label}
              label={row.label}
              available={row.available}
              pending={row.pending}
              color={row.color}
              preferred={row.preferred}
            />
          ))}
        </View>
        {languageStatus?.details?.isCurrentSeason ? (
          <View style={styles.dubCurrent}>
            <Text style={styles.dubCurrentText}>● Current season dub</Text>
          </View>
        ) : null}
        {comingSoonLanguages.length > 0 ? (
          <Text style={styles.comingSoonText}>
            Coming soon: {comingSoonLanguages.join(', ')}
          </Text>
        ) : null}
        <Text style={styles.dubNote}>Sub availability is not verified here.</Text>
        <PressableScale onPress={() => navigation.navigate('Settings')}>
          <Text style={styles.dubSettingsLink}>Change preferred language in Settings →</Text>
        </PressableScale>
      </Section>

      {scoreDistribution.length > 0 ? (
        <Section title="Score Distribution" accent={primaryAccent} delay={670}>
          <View style={styles.distWrap}>
            {scoreDistribution.map((row, index) => {
              const value = Number(row.amount) || 0;
              return (
                <DistributionBar
                  key={`${row.score}_${index}`}
                  label={`${formatScore(Number(row.score) || 0)} / 10`}
                  value={value}
                  max={Math.max(...scoreDistribution.map((item) => Number(item.amount) || 0), 1)}
                  color={getScoreColor(Number(row.score) * 10 || 0)}
                  detail={`${value.toLocaleString()} votes`}
                />
              );
            })}
          </View>
        </Section>
      ) : null}

      {statusDistribution.length > 0 ? (
        <Section title="Status Distribution" accent={primaryAccent} delay={700}>
          <View style={styles.distWrap}>
            {statusDistribution.map((row, index) => {
              const value = Number(row.amount) || 0;
              return (
                <DistributionBar
                  key={`${row.status}_${index}`}
                  label={titleCase(row.status || 'Unknown')}
                  value={value}
                  max={Math.max(...statusDistribution.map((item) => Number(item.amount) || 0), 1)}
                  color={primaryAccent}
                  detail={value.toLocaleString()}
                />
              );
            })}
          </View>
        </Section>
      ) : null}

      {characters.length > 0 ? (
        <Section title="Characters" accent={primaryAccent} delay={730}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mediaScroll}
          >
            {characters.map((edge) => {
              const image = edge.node.image?.large || edge.node.image?.medium;
              const va = edge.voiceActors?.[0];
              const charName = edge.node.name?.full || edge.node.name?.native || 'Unknown';
              return (
                <PressableScale
                  key={edge.node.id}
                  style={styles.charCardV2}
                  onPress={() => openDiscover('characters', charName, { query: charName })}
                  accessibilityLabel={`Find ${charName}`}
                >
                  <SafeImage
                    uri={image}
                    fallbackLabel={charName}
                    style={styles.charImageV2}
                    accessibilityLabel={charName}
                  />
                  {va?.image?.medium ? (
                    <View style={styles.vaRow}>
                      <SafeImage
                        uri={va.image.medium}
                        fallbackLabel={va.name.full}
                        style={styles.vaAvatar}
                      />
                      <Text style={styles.vaLabel} numberOfLines={1}>
                        {va.name.full}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={styles.charNameV2} numberOfLines={2}>
                    {charName}
                  </Text>
                  {edge.role ? (
                    <Text style={styles.charRoleV2} numberOfLines={1}>
                      {edge.role}
                    </Text>
                  ) : null}
                </PressableScale>
              );
            })}
          </ScrollView>
        </Section>
      ) : null}

      <Section title="Reviews" accent={primaryAccent} delay={760}>
        {loggedIn ? (
          <View style={styles.reviewForm}>
            <RatingSelector
              value={reviewRating}
              onChange={setReviewRating}
              tint={primaryAccent}
              label="Rate this anime"
            />
            <TextInput
              style={styles.reviewInput}
              placeholder="Share your thoughts (optional)"
              placeholderTextColor={colors.textDim}
              value={reviewComment}
              onChangeText={setReviewComment}
              multiline
              maxLength={2000}
              textAlignVertical="top"
            />
            <PressableScale
              style={[styles.reviewButton, styles.reviewPostButton, { backgroundColor: primaryAccent }, submittingReview && { opacity: 0.6 }]}
              onPress={submitReview}
              disabled={submittingReview}
            >
              {submittingReview ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.reviewButtonText}>Post Review</Text>
              )}
            </PressableScale>
          </View>
        ) : (
          <PressableScale style={styles.signInPrompt} onPress={() => navigation.navigate('Login')}>
            <Text style={styles.signInPromptText}>Sign in to write a review →</Text>
          </PressableScale>
        )}

        {reviews.length === 0 ? (
          <Text style={styles.mutedText}>No reviews yet. Be the first!</Text>
        ) : (
          reviews.map((review) => (
            <View key={review.id} style={styles.reviewCard}>
              <View style={styles.reviewHeader}>
                <Text style={styles.reviewUser}>@{review.user?.username || 'user'}</Text>
                <Text style={styles.reviewScore}>★ {review.rating}/10</Text>
              </View>
              {review.comment ? <Text style={styles.reviewText}>{review.comment}</Text> : null}
              <Text style={styles.reviewTime}>
                {new Date(review.createdAt).toLocaleDateString()}
              </Text>
            </View>
          ))
        )}
        <PressableScale
          onPress={() =>
            navigation.navigate('ThreadList', { animeId: anime.id, animeTitle: title })
          }
        >
          <Text style={styles.discussionLink}>Join the fandom discussion →</Text>
        </PressableScale>
      </Section>

      {recs.length > 0 ? (
        <Section title="More Like This" accent={primaryAccent} delay={790}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.mediaScroll}
          >
            {recs.map((rec, index) => (
              <MediaPosterCard
                key={rec.id}
                media={rec}
                accent={primaryAccent}
                featured={index === 0}
                onPress={() => navigation.push('AnimeDetail', { id: rec.id, title: mediaTitle(rec) })}
              />
            ))}
          </ScrollView>
        </Section>
      ) : null}

      {/* Adsterra Sponsored Ad — at the bottom of the detail page. */}
      <AdBanner size="medium" placement="detail-inline" />

      </Reanimated.ScrollView>

      {trailerVisible && trailerEmbedUrl ? (
        <Modal
          visible
          animationType={reducedMotion ? 'none' : 'slide'}
          onRequestClose={() => setTrailerVisible(false)}
        >
          <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {title} · Trailer
              </Text>
              <PressableScale
                onPress={() => setTrailerVisible(false)}
                accessibilityLabel="Close trailer"
              >
                <Text style={[styles.modalClose, { color: primaryAccent }]}>✕ Close</Text>
              </PressableScale>
            </View>
            <View style={styles.modalPlayer}>
              <WebView
                source={{ uri: trailerEmbedUrl, headers: { Referer: 'https://www.youtube-nocookie.com/' } }}
                style={styles.modalWebView}
                javaScriptEnabled
                domStorageEnabled
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                mediaPlaybackRequiresUserAction={true}
                mixedContentMode="compatibility"
                androidLayerType="hardware"
                startInLoadingState
                originWhitelist={['*']}
                allowsProtectedMedia
                setSupportMultipleWindows={false}
                renderLoading={() => (
                  <View style={styles.modalLoading}>
                    <ActivityIndicator color={primaryAccent} />
                    <Text style={{ color: '#fff', marginTop: 10, fontSize: 12 }}>Loading trailer…</Text>
                  </View>
                )}
                onShouldStartLoadWithRequest={(req) => {
                  // Keep playback inside the player; block accidental external nav.
                  const u = (req.url || '').toLowerCase();
                  if (u.startsWith('https://www.youtube-nocookie.com') || u.startsWith('https://www.youtube.com/embed') || u.startsWith('https://m.youtube.com') || u.startsWith('about:blank') || u.startsWith('blob:')) return true;
                  if (u.includes('youtube.com/watch') || u.includes('youtu.be/')) return false;
                  return true;
                }}
                userAgent="Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
              />
              <TouchableOpacity
                style={{ paddingVertical: 10, alignItems: 'center' }}
                onPress={() => trailerId && Linking.openURL(`https://www.youtube.com/watch?v=${trailerId}`)}
              >
                <Text style={{ color: primaryAccent, fontWeight: '700', fontSize: 12 }}>Open on YouTube</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = themed(() => ({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  hero: {
    height: 264,
    width: '100%',
    overflow: 'hidden',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    backgroundColor: colors.surfaceLight,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.surface,
  },
  heroEdge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    opacity: 0.55,
  },
  heroBadgeRow: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    backgroundColor: 'rgba(16,10,24,0.5)',
  },
  heroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  heroEyebrow: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  heroScorePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    backgroundColor: 'rgba(16,10,24,0.5)',
  },
  heroScoreText: {
    fontSize: 11,
    fontWeight: '900',
  },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: -54,
    paddingHorizontal: spacing.md,
  },
  poster: {
    width: 104,
    height: 150,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceLight,
    borderWidth: 2,
    borderColor: colors.background,
  },
  posterPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterPlaceholderText: {
    color: colors.textDim,
    fontSize: fontSize.xl,
  },
  headerInfo: {
    flex: 1,
    marginLeft: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
    lineHeight: 23,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaChip: {
    color: colors.secondary,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  metaText: {
    color: colors.textDim,
    fontSize: fontSize.xs,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  scoreBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  scoreBadgeText: {
    color: '#FFFFFF',
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  popularity: {
    color: colors.textDim,
    fontSize: fontSize.xs,
  },
  nextEp: {
    color: colors.primary,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  shareRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  shareButton: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  shareButtonText: {
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  section: {
    paddingHorizontal: spacing.md,
    marginTop: spacing.lg,
  },
  sectionPanel: {
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: alpha(colors.surface, 0.72),
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  sectionPanelInner: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    zIndex: 2,
  },
  sectionBody: { flexShrink: 1 },
  sectionHairline: {
    position: 'absolute',
    top: 0,
    left: spacing.md,
    right: spacing.md,
    height: 1,
    zIndex: 1,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.md,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  sectionAccent: {
    width: 4,
    height: 18,
    borderRadius: 2,
  },
  seeAll: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  description: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 21,
  },
  genreWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  genreChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(34,211,238,0.1)',
    borderWidth: 0.5,
    borderColor: 'rgba(34,211,238,0.35)',
  },
  genreText: {
    color: colors.secondary,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  mutedText: {
    color: colors.textDim,
    fontSize: fontSize.sm,
  },
  detailText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    flexBasis: '45%',
    flexGrow: 1,
  },
  rankChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  rankText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
    textAlign: 'center',
  },
  staffChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
    alignItems: 'center',
  },
  staffRole: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },
  comingSoonText: {
    color: colors.primary,
    fontSize: fontSize.xs,
    marginTop: spacing.xs,
  },
  signInPrompt: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: 'rgba(192,132,252,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(192,132,252,0.35)',
  },
  signInPromptText: {
    color: colors.primary,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  statusScroll: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  statusChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  statusChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  statusChipText: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
  },
  statusChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  trackerCard: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  trackerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trackerLabel: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  removeText: {
    color: colors.error,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceLight,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  progressActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  progressButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  progressButtonPrimary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    flex: 2,
  },
  progressButtonText: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  progressButtonTextPrimary: {
    color: '#FFFFFF',
  },
  ratingLabel: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.md,
  },
  ratingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.xs,
  },
  ratingDot: {
    width: 28,
    height: 28,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingDotActive: {
    backgroundColor: colors.primary,
  },
  ratingDotText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  ratingDotTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  actionGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  actionIcon: {
    color: colors.primary,
    fontSize: 18,
    marginBottom: 2,
  },
  actionLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  trailerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  trailerThumb: {
    width: 104,
    height: 66,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
  },
  trailerFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  trailerFallbackText: {
    color: colors.primary,
    fontSize: 24,
    fontWeight: '800',
  },
  trailerCopy: { flex: 1 },
  trailerTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  trailerSub: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 2,
  },
  trailerArrow: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: '700',
  },
  guideCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  guideCopy: { flex: 1 },
  guideTitle: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  guideSub: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 3,
    lineHeight: 15,
  },
  guideCta: {
    color: colors.primary,
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  dubBadge: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  dubText: {
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  dubSettingsLink: {
    color: colors.textDim,
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
  },
  charScroll: {
    gap: spacing.sm,
  },
  charCard: {
    width: 96,
  },
  charImage: {
    width: 96,
    height: 128,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
  },
  charName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  charRole: {
    color: colors.primary,
    fontSize: 12,
    marginTop: 1,
  },
  charVa: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 1,
  },
  reviewForm: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  reviewInput: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    borderWidth: 0.5,
    borderColor: colors.border,
    color: colors.text,
    padding: spacing.md,
    minHeight: 80,
    fontSize: fontSize.sm,
    marginTop: spacing.sm,
  },
  reviewButton: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  reviewButtonText: {
    color: '#FFFFFF',
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  reviewCard: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  reviewUser: {
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '700',
  },
  reviewScore: {
    color: colors.warning,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  reviewText: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    lineHeight: 19,
  },
  reviewTime: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: spacing.xs,
  },
  recScroll: {
    gap: spacing.sm,
  },
  recCard: {
    width: 104,
  },
  recImage: {
    width: 104,
    height: 148,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceLight,
  },
  recTitle: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '600',
    marginTop: spacing.xs,
    lineHeight: 16,
  },

  /* Cinematic detail redesign */
  likeButton: {
    flex: 1,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statTile: {
    flexBasis: '46%',
    flexGrow: 1,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  statValue: {
    color: colors.text,
    fontSize: fontSize.lg,
    fontWeight: '800',
  },
  statLabel: {
    color: colors.textDim,
    fontSize: 12,
    letterSpacing: 0.4,
    marginTop: 2,
  },
  synopsisPanel: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
    borderLeftWidth: 3,
  },
  synopsisEyebrow: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: spacing.xs,
  },
  detailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  detailTile: {
    flexBasis: '45%',
    flexGrow: 1,
    padding: spacing.sm,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  detailLabel: {
    color: colors.textDim,
    fontSize: 12,
    letterSpacing: 0.3,
  },
  detailValue: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '700',
    marginTop: 3,
  },
  studioChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  studioMark: {
    color: colors.secondary,
    fontSize: 12,
  },
  tagChip: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderColor: colors.border,
  },
  trailerGlow: {
    borderRadius: borderRadius.lg,
  },
  watchWrap: {
    gap: spacing.sm,
  },
  watchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  watchIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  watchIconText: {
    fontSize: 15,
    fontWeight: '800',
  },
  watchLogoImg: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  watchArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dubWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  dubCurrent: {
    marginTop: spacing.sm,
  },
  dubCurrentText: {
    color: colors.secondary,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  dubNote: {
    color: colors.textDim,
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
  },
  dubCastScroll: {
    gap: spacing.sm,
  },
  distWrap: {
    gap: spacing.sm,
  },
  distRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  distLabel: {
    width: 76,
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '700',
  },
  distTrack: {
    flex: 1,
    height: 8,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceLight,
    overflow: 'hidden',
  },
  distFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },
  distValue: {
    width: 72,
    textAlign: 'right',
    color: colors.textDim,
    fontSize: 12,
  },
  mediaScroll: {
    gap: spacing.md,
    paddingRight: spacing.md,
  },
  mediaGlow: {
    borderRadius: borderRadius.md,
  },
  mediaCard: {
    width: 132,
    padding: 6,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  mediaCardFeatured: {
    borderColor: colors.primary,
  },
  mediaPoster: {
    width: '100%',
    height: 178,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceLight,
  },
  mediaScoreBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  mediaScoreText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  mediaRankBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  mediaRankText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  mediaName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '800',
    marginTop: spacing.xs,
    lineHeight: 16,
  },
  mediaMeta: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 2,
  },
  personScroll: {
    gap: spacing.md,
    paddingRight: spacing.md,
  },
  personCard: {
    width: 108,
    alignItems: 'center',
  },
  personImage: {
    width: 92,
    height: 92,
    borderRadius: borderRadius.full,
    borderWidth: 2,
    backgroundColor: colors.surfaceLight,
  },
  personBadge: {
    position: 'absolute',
    top: 0,
    right: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  personBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  personName: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '800',
    marginTop: spacing.sm,
    textAlign: 'center',
    lineHeight: 15,
  },
  personSubtitle: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
    lineHeight: 14,
  },
  charCardV2: {
    width: 124,
    padding: 6,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },
  charImageV2: {
    width: '100%',
    height: 152,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceLight,
  },
  vaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  vaAvatar: {
    width: 26,
    height: 26,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceLight,
  },
  vaLabel: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 12,
  },
  charNameV2: {
    color: colors.text,
    fontSize: fontSize.xs,
    fontWeight: '800',
    marginTop: spacing.xs,
    lineHeight: 15,
  },
  charRoleV2: {
    color: colors.primary,
    fontSize: 12,
    marginTop: 2,
  },
  reviewPostButton: {
    alignItems: 'center',
  },
  discussionLink: {
    color: colors.textDim,
    fontSize: fontSize.xs,
    marginTop: spacing.sm,
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modalTitle: {
    flex: 1,
    color: colors.text,
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  modalClose: {
    fontSize: fontSize.xs,
    fontWeight: '800',
  },
  modalPlayer: {
    flex: 1,
    backgroundColor: '#000',
  },
  modalWebView: {
    flex: 1,
    backgroundColor: '#000',
  },
  modalLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#05050a',
  },
}));
