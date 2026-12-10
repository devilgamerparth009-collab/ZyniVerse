import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LIST_PERF } from '../utils/listPerf';
import {
  ActivityIndicator,
  Share,
  Alert,
  Animated,
  FlatList,
  Keyboard,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import ScreenHeader from '../components/ScreenHeader';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import SafeImage from '../components/SafeImage';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import SectionHeading from '../components/cinematic/SectionHeading';
import AnimatedTabBar, { type AnimatedTabItem } from '../components/AnimatedTabBar';
import {
  EmptyBlock,
  ErrorBlock,
  SocialAvatar,
  UserName,
} from '../components/social/SocialBits';
import { fontSize, spacing } from '../theme';
import { alpha, neon, panel, radius, space } from '../theme/cinematic';
import { api } from '../services/api';
import { absoluteAvatarUrl, cleanText, timeAgo } from '../utils/helpers';
import { openSafeWebUrl } from '../utils/safeLinks';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { maybePromptForReview } from '../services/reviewPrompt';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';

const HOT_TAKE_COPY =
  "Got a hot take? Drop it. Share thoughts, theories, and opinions with fans who'll agree — or disagree.";

const FEED_CACHE_TTL = 3 * 60_000;
type FeedBundle = { items: FeedItem[] };

const TYPE_META: Record<string, { emoji: string; accent: string; label: string }> = {
  POST: { emoji: '💬', accent: '#60a5fa', label: 'Post' },
  HOT_TAKE: { emoji: '🔥', accent: neon.rose, label: 'Hot take' },
  MOMENT: { emoji: '✨', accent: '#a78bfa', label: 'Moment' },
  REEL: { emoji: '🎬', accent: '#f472b6', label: 'Reel' },
  MEME: { emoji: '😂', accent: '#facc15', label: 'Meme' },
  CLIP: { emoji: '🎞️', accent: '#fb923c', label: 'Clip' },
  FANART: { emoji: '🎨', accent: '#22d3ee', label: 'Fan Art' },
  COSPLAY: { emoji: '📸', accent: '#34d399', label: 'Cosplay' },
  WALLPAPER: { emoji: '🖼️', accent: '#5eead4', label: 'Wallpaper' },
  BLOG: { emoji: '✍️', accent: '#60a5fa', label: 'Blog' },
  NEWS: { emoji: '📰', accent: '#f87171', label: 'News' },
  hot_take: { emoji: '🔥', accent: neon.rose, label: 'Hot take' },
};

interface FeedItem {
  id: string;
  type: string;
  title?: string | null;
  body?: string | null;
  image?: string | null;
  href?: string | null;
  author?: { username?: string; avatar?: string | null; id?: string } | null;
  createdAt?: string;
  likes?: number;
  views?: number;
  likedByMe?: boolean;
}

type Mode = 'foryou' | 'following';

const TABS: AnimatedTabItem<Mode>[] = [
  { key: 'foryou', label: 'For you', emoji: '✨' },
  { key: 'following', label: 'Following', emoji: '🤝' },
];

function metaFor(type?: string | null) {
  const key = (type || '').toUpperCase();
  return (
    TYPE_META[key] ||
    TYPE_META[type || ''] || {
      emoji: '✨',
      accent: neon.violet,
      label: (type || 'Post').replace(/_/g, ' '),
    }
  );
}

function compactNumber(value?: number | null): string {
  const n = value || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function FeedSkeleton() {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (reducedMotion) {
      pulse.setValue(0.6);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);

  return (
    <View style={styles.skeletonWrap}>
      {[0, 1, 2].map((key) => (
        <Animated.View key={key} style={{ opacity: pulse }}>
          <NeonSurface tint={neon.magenta} style={styles.skeletonCard}>
            <View style={styles.skeletonRow}>
              <View style={[styles.skeletonAvatar, { backgroundColor: colors.surfaceLight }]} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={[styles.skeletonLine, { width: '38%', backgroundColor: colors.surfaceLight }]} />
                <View style={[styles.skeletonLine, { width: '24%', backgroundColor: colors.surfaceLight }]} />
              </View>
            </View>
            <View style={[styles.skeletonLine, { width: '88%', marginTop: 14, backgroundColor: colors.surfaceLight }]} />
            <View style={[styles.skeletonLine, { width: '64%', marginTop: 8, backgroundColor: colors.surfaceLight }]} />
            <View style={[styles.skeletonMedia, { backgroundColor: colors.surfaceLight }]} />
          </NeonSurface>
        </Animated.View>
      ))}
    </View>
  );
}

function FeedCard({
  item,
  index,
  liked,
  onLike,
  onOpen,
}: {
  item: FeedItem;
  index: number;
  liked: boolean;
  onLike: () => void;
  onOpen: () => void;
}) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const heart = useRef(new Animated.Value(1)).current;
  const authorName = item.author?.username || 'ZyniVerse';
  const meta = metaFor(item.type);
  const likeCount = item.likes || 0;

  useEffect(() => {
    if (liked && !reducedMotion) {
      heart.setValue(0.62);
      Animated.spring(heart, {
        toValue: 1,
        speed: 34,
        bounciness: 12,
        useNativeDriver: true,
      }).start();
    } else {
      heart.setValue(1);
    }
  }, [heart, liked, reducedMotion]);

  return (
    <FadeInView
      delay={Math.min(index % 6, 5) * space.hair * 9}
      duration={430}
      offset={16}
      from="left"
      style={styles.cardWrap}
    >
      <NeonSurface tint={meta.accent} style={styles.card}>
        <View
          pointerEvents="none"
          style={[styles.accentStrip, { backgroundColor: meta.accent }]}
        />
        <View
          pointerEvents="none"
          style={[styles.inkSpine, { backgroundColor: alpha(meta.accent, 0.92) }]}
        />
        <View
          pointerEvents="none"
          style={[styles.inkSlash, { backgroundColor: alpha(meta.accent, 0.7) }]}
        />
        <PressableScale
          onPress={onOpen}
          scaleTo={0.985}
          style={styles.cardPress}
          accessibilityLabel={`Open ${meta.label}`}
        >
          <View
            style={[
              styles.typeBadge,
              { borderColor: alpha(meta.accent, 0.4), backgroundColor: alpha(meta.accent, 0.14) },
            ]}
          >
            <Text style={[styles.typeBadgeText, { color: meta.accent }]}>
              {meta.emoji} {meta.label}
            </Text>
          </View>

          <View style={styles.authorRow}>
            <SocialAvatar uri={item.author?.avatar} name={authorName} size={38} />
            <View style={{ flex: 1 }}>
              <UserName name={authorName} style={[styles.author, { color: colors.text }]} />
              <Text style={[styles.time, { color: colors.textDim }]}>
                {item.type?.replace(/_/g, ' ')}
                {item.createdAt ? ` · ${timeAgo(item.createdAt)}` : ''}
              </Text>
            </View>
          </View>

          {!!item.title && (
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
              {cleanText(item.title)}
            </Text>
          )}
          {!!item.body && (
            <Text style={[styles.body, { color: colors.textMuted }]} numberOfLines={5}>
              {cleanText(item.body)}
            </Text>
          )}

          {!!item.image && (
            <View style={styles.mediaWrap}>
              <SafeImage
                uri={absoluteAvatarUrl(item.image)}
                style={styles.image}
                fallbackLabel={item.title || item.body || meta.label}
                accessibilityLabel={item.title || meta.label}
              />
              <View pointerEvents="none" style={styles.mediaSheen} />
            </View>
          )}
        </PressableScale>

        <View style={[styles.metaRow, { borderTopColor: colors.border }]}>
          <PressableScale
            onPress={onLike}
            scaleTo={0.82}
            style={styles.actionButton}
            accessibilityLabel={liked ? 'Unlike post' : 'Like post'}
          >
            <Animated.View style={{ transform: [{ scale: heart }] }}>
              <Ionicons
                name={liked ? 'heart' : 'heart-outline'}
                size={15}
                color={liked ? neon.rose : colors.textDim}
              />
            </Animated.View>
            <Text
              style={[
                styles.actionText,
                { color: liked ? neon.rose : colors.textDim },
              ]}
            >
              {compactNumber(likeCount)}
            </Text>
          </PressableScale>

          <View style={styles.viewsPill}>
            <Ionicons name="eye-outline" size={14} color={colors.textDim} />
            <Text style={[styles.actionText, { color: colors.textDim }]}>
              {compactNumber(item.views)}
            </Text>
          </View>

          <PressableScale
            onPress={onOpen}
            scaleTo={0.9}
            style={styles.openButton}
            accessibilityLabel="Open post"
          >
            <Text style={[styles.openText, { color: meta.accent }]}>Open</Text>
            <Ionicons name="chevron-forward" size={13} color={meta.accent} />
          </PressableScale>
        </View>
      </NeonSurface>
    </FadeInView>
  );
}

export default function FeedScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors: themeColors } = useTheme();
  const reducedMotion = useReducedMotion();
  const { signedIn } = useSocialAuth();

  const [mode, setMode] = useState<Mode>('foryou');
  const feedKey = `feed:${mode}:v2`;
  const cachedFeed = useRef(getScreenCache<FeedBundle>(feedKey, FEED_CACHE_TTL)).current;
  const [items, setItems] = useState<FeedItem[]>(cachedFeed?.items ?? []);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(!cachedFeed);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [focused, setFocused] = useState(false);
  const composerGlow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reducedMotion) {
      composerGlow.setValue(focused ? 0.55 : 0);
      return;
    }
    Animated.timing(composerGlow, {
      toValue: focused ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [composerGlow, focused, reducedMotion]);

  const fetchFeed = useCallback(async (): Promise<FeedBundle> => {
    const data = await api.feed.get(mode, 24);
    return { items: data?.items || [] };
  }, [mode]);

  const loadFeed = useCachedLoader<FeedBundle>(feedKey, fetchFeed, FEED_CACHE_TTL);

  const load = useCallback(
    async (force = false) => {
      try {
        setError(null);
        const { data } = await loadFeed(force);
        const serverItems: FeedItem[] = data?.items || [];
        const nextLikes: Record<string, boolean> = {};
        for (const item of serverItems) {
          if (typeof item.likedByMe === 'boolean') nextLikes[item.id] = item.likedByMe;
        }
        setLikedIds(nextLikes);
        setItems(serverItems);
      } catch (e: any) {
        setError(e?.message || 'Could not load your feed');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadFeed]
  );

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setItems([]);
    setLoading(true);
  };

  const onRefresh = () => {
    setRefreshing(true);
    void load(true);
  };

  const toggleLike = useCallback(
    async (id: string) => {
      if (!signedIn) {
        navigation.navigate('Login');
        return;
      }
      const match = /^post-(.+)$/.exec(id);
      if (!match) {
        Alert.alert('Likes', 'Likes are available on community posts.');
        return;
      }

      const postId = match[1];
      const previousLiked = !!likedIds[id];
      const next = !previousLiked;
      const previousCount = items.find((item) => item.id === id)?.likes || 0;

      setLikedIds((prev) => ({ ...prev, [id]: next }));
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, likes: Math.max(0, previousCount + (next ? 1 : -1)) } : item
        )
      );

      try {
        const result = await api.posts.like(postId, next);
        setLikedIds((prev) => ({ ...prev, [id]: result.liked }));
        setItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, likes: result.likeCount } : item))
        );
      } catch (e: any) {
        setLikedIds((prev) => ({ ...prev, [id]: previousLiked }));
        setItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, likes: previousCount } : item))
        );
        setError(e?.message || 'Could not save your like');
      }
    },
    [items, likedIds, navigation, signedIn]
  );

  const insertMention = () => setDraft((v)=> (v ? v + ' @' : '@'));
  const useDailyPrompt = () => setDraft((v)=> v || "Today's anime take: ");
  const inviteFriends = async () => { try { await Share.share({ message: 'Join me on ZyniVerse - anime feed, stories, channels & more: https://zyniverse.in' }); } catch {} };

  const postHotTake = useCallback(async () => {
    const body = draft.trim();
    if (!body || posting) return;
    if (!signedIn) {
      navigation.navigate('Login');
      return;
    }
    setPosting(true);
    Keyboard.dismiss();
    try {
      await api.posts.create(body);
      setDraft('');
      await load(true);
      void maybePromptForReview('hot-take');
    } catch (e: any) {
      setError(e?.message || 'Could not share your hot take');
    } finally {
      setPosting(false);
    }
  }, [draft, posting, signedIn, navigation, load]);

  const openItem = (item: FeedItem) => {
    if (item.author?.username) {
      navigation.navigate('UserProfile', { username: item.author.username });
      return;
    }
    if (item.href) {
      openSafeWebUrl(item.href, '/feed');
      return;
    }
    Alert.alert(cleanText(item.title) || 'Post', cleanText(item.body) || 'No more details.');
  };

  const header = (
    <FadeInView delay={40} duration={460} offset={12} from="left">
      <View style={styles.headerStack}>
        <View style={styles.composerWrap}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.composerGlow,
              { opacity: composerGlow, backgroundColor: alpha(neon.magenta, 0.12) },
            ]}
          />
          <NeonSurface tint={neon.magenta} active={focused} style={styles.composer}>
            <View style={styles.composerTopRow}>
              <View style={styles.eyebrowRow}>
                <View style={[styles.eyebrowDot, { backgroundColor: neon.magenta }]} />
                <Text style={[styles.eyebrow, { color: neon.magenta }]}>HOT TAKE STUDIO</Text>
              </View>
              <Text style={[styles.counter, { color: themeColors.textDim }]}>
                {draft.length}/500
              </Text>
            </View>

            <Text style={[styles.hotTakeCopy, { color: themeColors.text }]}>{HOT_TAKE_COPY}</Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder="Drop your hot take…"
              placeholderTextColor={themeColors.textDim}
              style={[styles.composerInput, { color: themeColors.text }]}
              multiline
              maxLength={500}
            />

            <View style={{ flexDirection:'row', gap:8, marginTop:10, flexWrap:'wrap' }}>
              <PressableScale onPress={insertMention} scaleTo={0.96} style={{ paddingHorizontal:10, paddingVertical:7, borderRadius:999, borderWidth:1, borderColor: alpha(themeColors.text,0.12), backgroundColor: alpha(themeColors.surfaceLight,0.6) }}>
                <Text style={{ color: themeColors.textMuted, fontSize:11, fontWeight:'700' }}>@ Mention</Text>
              </PressableScale>
              <PressableScale onPress={useDailyPrompt} scaleTo={0.96} style={{ paddingHorizontal:10, paddingVertical:7, borderRadius:999, borderWidth:1, borderColor: alpha(neon.magenta,0.2), backgroundColor: alpha(neon.magenta,0.08) }}>
                <Text style={{ color: themeColors.text, fontSize:11, fontWeight:'700' }}>Daily prompt</Text>
              </PressableScale>
              <PressableScale onPress={() => void inviteFriends()} scaleTo={0.96} style={{ paddingHorizontal:10, paddingVertical:7, borderRadius:999, borderWidth:1, borderColor: alpha(neon.cyan,0.2), backgroundColor: alpha(neon.cyan,0.08) }}>
                <Text style={{ color: themeColors.text, fontSize:11, fontWeight:'700' }}>Invite</Text>
              </PressableScale>
            </View>
            <View style={styles.composerFooter}>
              <View
                style={[
                  styles.localPill,
                  {
                    borderColor: themeColors.border,
                    backgroundColor: alpha(themeColors.surfaceLight, 0.7),
                  },
                ]}
              >
                <Ionicons name="people-outline" size={12} color={themeColors.textDim} />
                <Text style={[styles.localNote, { color: themeColors.textDim }]}>
                  Shared with the community
                </Text>
              </View>

              <PressableScale
                onPress={() => void postHotTake()}
                disabled={!draft.trim() || posting}
                scaleTo={0.9}
                style={[
                  styles.postBtn,
                  {
                    backgroundColor: draft.trim()
                      ? neon.magenta
                      : alpha(themeColors.surfaceLight, 0.9),
                  },
                ]}
                accessibilityLabel="Post hot take"
              >
                {posting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={[
                      styles.postBtnText,
                      { color: draft.trim() ? '#08090f' : themeColors.textDim },
                    ]}
                  >
                    Post
                  </Text>
                )}
              </PressableScale>
            </View>
          </NeonSurface>
          <View
            pointerEvents="none"
            style={[styles.inkSpine, { backgroundColor: alpha(neon.magenta, 0.95) }]}
          />
          <View
            pointerEvents="none"
            style={[styles.inkSlash, { backgroundColor: alpha(neon.magenta, 0.75) }]}
          />
        </View>

        <FadeInView delay={110} duration={420} offset={10} from="left">
          <View style={styles.tabsWrap}>
            <AnimatedTabBar<Mode>
              tabs={TABS}
              active={mode}
              onChange={switchMode}
              tint={neon.magenta}
              surface={themeColors.surface}
              border={themeColors.border}
              muted={themeColors.textMuted}
              equal
            />
          </View>
        </FadeInView>

        <FadeInView delay={160} duration={420} offset={10} from="left">
          <SectionHeading
            eyebrow="LIVE PULSE"
            title={mode === 'foryou' ? 'For you' : 'Following'}
            subtitle="Ranked community posts, reels and moments"
            tint={neon.magenta}
            actionLabel="Refresh"
            onAction={onRefresh}
          />
        </FadeInView>

        {!!error && items.length > 0 && (
          <PressableScale
            onPress={onRefresh}
            scaleTo={0.98}
            style={[
              styles.errorBanner,
              {
                borderColor: alpha(neon.rose, 0.4),
                backgroundColor: alpha(neon.rose, 0.1),
              },
            ]}
            accessibilityLabel="Retry loading feed"
          >
            <Ionicons name="alert-circle-outline" size={14} color={neon.rose} />
            <Text style={[styles.errorBannerText, { color: neon.rose }]}>
              {error} · Tap to retry
            </Text>
          </PressableScale>
        )}
      </View>
    </FadeInView>
  );

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background }]}>
      <AmbientGlow tint={neon.magenta} tintAlt={neon.violet} intensity={0.85} />
      <ScreenHeader
        title="Social Feed"
        emoji="📰"
        subtitle="What the community is posting"
        accent={neon.magenta}
        right={
          <PressableScale
            onPress={() => navigation.navigate('SocialSpotlight')}
            scaleTo={0.9}
            style={[
              styles.headerAction,
              {
                borderColor: alpha(neon.magenta, 0.4),
                backgroundColor: alpha(neon.magenta, 0.12),
              },
            ]}
            accessibilityLabel="Open social spotlight"
          >
            <Text style={[styles.headerActionText, { color: neon.magenta }]}>Spotlight</Text>
            <Ionicons name="chevron-forward" size={12} color={neon.magenta} />
          </PressableScale>
        }
      />

      <FlatList {...LIST_PERF}
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <FeedCard
            item={item}
            index={index}
            liked={!!likedIds[item.id]}
            onLike={() => toggleLike(item.id)}
            onOpen={() => openItem(item)}
          />
        )}
        ListHeaderComponent={header}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + space.stage },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={neon.magenta} />
        }
        ListEmptyComponent={
          loading ? (
            <FeedSkeleton />
          ) : error ? (
            <ErrorBlock message={error} onRetry={() => void load(true)} />
          ) : (
            <EmptyBlock
              emoji="🔥"
              title="No hot takes yet"
              message="Write the first one above. Your post will be visible to the whole community."
            />
          )
        }
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  headerStack: {
    gap: spacing.sm,
  },
  headerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  headerActionText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  composerWrap: {
    position: 'relative',
    marginTop: spacing.sm,
  },
  composerGlow: {
    position: 'absolute',
    top: -6,
    left: -6,
    right: -6,
    bottom: -6,
    borderRadius: radius.panel,
  },
  composer: {
    padding: spacing.md,
  },
  composerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  counter: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  hotTakeCopy: {
    fontSize: fontSize.xs,
    lineHeight: 17,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  composerInput: {
    minHeight: 54,
    maxHeight: 120,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.card,
    backgroundColor: '#00000033',
    fontSize: fontSize.sm,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
  composerFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: spacing.sm,
  },
  localPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  localNote: {
    fontSize: 11,
    fontWeight: '700',
  },
  postBtn: {
    minWidth: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: radius.chip,
  },
  postBtnText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  tabsWrap: {
    marginTop: 2,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  cardWrap: {
    marginBottom: spacing.md,
  },
  card: {
    padding: spacing.md,
  },
  cardPress: {
    width: '100%',
  },
  accentStrip: {
    position: 'absolute',
    top: 0,
    left: radius.card,
    right: radius.card,
    height: 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  inkSpine: {
    position: 'absolute',
    top: panel.notch,
    bottom: panel.notch,
    left: 0,
    width: panel.spine,
    borderRadius: panel.spine,
  },
  inkSlash: {
    position: 'absolute',
    top: 14,
    right: 5,
    width: 22,
    height: 1.5,
    borderRadius: 1,
    transform: [{ rotate: `${panel.slash}deg` }],
  },
  typeBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.chip,
    paddingHorizontal: 9,
    paddingVertical: 4,
    marginBottom: spacing.sm,
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  author: {
    fontSize: fontSize.sm,
    fontWeight: '800',
  },
  time: {
    fontSize: 12,
    marginTop: 1,
    textTransform: 'capitalize',
  },
  title: {
    fontSize: fontSize.md,
    fontWeight: '800',
    marginTop: spacing.sm,
    lineHeight: 22,
  },
  body: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: 5,
  },
  mediaWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.card,
    overflow: 'hidden',
    marginTop: spacing.sm,
    backgroundColor: '#00000044',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  mediaSheen: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '35%',
    backgroundColor: 'rgba(0,0,0,0.12)',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  viewsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  openButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: 'auto',
  },
  openText: {
    fontSize: 12,
    fontWeight: '900',
  },
  skeletonWrap: {
    gap: spacing.md,
  },
  skeletonCard: {
    padding: spacing.md,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  skeletonAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  skeletonLine: {
    height: 9,
    borderRadius: 5,
  },
  skeletonMedia: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.card,
    marginTop: 14,
  },
});
