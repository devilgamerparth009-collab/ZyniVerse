import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useTabBarMetrics } from '../hooks/useTabBarHeight';
import { colors, spacing, fontSize, borderRadius, themed } from '../theme';
import { alpha, auraTint, ink, panel } from '../theme/cinematic';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import {
  ArenaConsoleLabel,
  ArenaNeonFrame,
  ArenaStatPills,
  ArenaStatusPill,
  ArenaTags,
  ArenaTicker,
  ARENA_AMBER,
  ARENA_CYAN,
  ARENA_MAGENTA,
  ARENA_VIOLET,
} from '../components/cinematic/Arena';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import SafeImage from '../components/SafeImage';
import { api } from '../services/api';
import { getScreenCache } from '../utils/screenCache';
import { useCachedLoader } from '../hooks/useCachedLoader';
import { CharacterTournament } from '../types';
import ErrorView from '../components/ErrorView';
import AdBanner from '../components/AdBanner';

const TOURNAMENT_CACHE_KEY = 'tournaments:list:v1';
const TOURNAMENT_CACHE_TTL = 3 * 60_000;

const STATUS_META: Record<string, { label: string; color: string; badge: string }> = {
  active: { label: 'LIVE BATTLE', color: ARENA_MAGENTA, badge: '⚔️' },
  qualifying: { label: 'QUALIFYING', color: ARENA_CYAN, badge: '🔥' },
  upcoming: { label: 'UPCOMING', color: ARENA_AMBER, badge: '⏳' },
  completed: { label: 'HALL OF FAME', color: '#22c55e', badge: '🏆' },
  cancelled: { label: 'CLOSED', color: '#ef4444', badge: '✕' },
};

/** Related features fans can jump to straight from the arena. */
const EXPLORE_ITEMS: {
  key: 'battle' | 'polls' | 'contests' | 'games';
  icon: string;
  label: string;
  sub: string;
  tint: string;
}[] = [
  { key: 'battle', icon: '⚔️', label: 'Character Battle', sub: 'Daily 1v1 matchup', tint: ARENA_MAGENTA },
  { key: 'polls', icon: '🗳️', label: 'Character Polls', sub: 'Vote in Dream 16 brackets', tint: ARENA_VIOLET },
  { key: 'contests', icon: '🎯', label: 'Contests', sub: 'Community challenges', tint: ARENA_AMBER },
  { key: 'games', icon: '🎮', label: 'Anime Games', sub: 'Play mini games', tint: '#a855f7' },
];

const HERO_STATS = [
  { icon: '🔥', label: '7-DAY QUALIFIERS', color: ARENA_CYAN },
  { icon: '⚔️', label: 'SINGLE ELIM', color: '#f87171' },
  { icon: '🗳️', label: 'ONE VOTE EACH', color: '#a78bfa' },
];

const HERO_TAGS = [
  { icon: '🔥', label: 'Qualifying', color: ARENA_CYAN },
  { icon: '⚔️', label: '1v1 Battles', color: '#f87171' },
  { icon: '⚡', label: 'Auto Rounds', color: '#facc15' },
  { icon: '👥', label: 'Community', color: '#a78bfa' },
];

const HUB_TICKER = [
  { text: 'Qualifying Open', icon: '🔥', color: ARENA_CYAN },
  { text: '1v1 Battles', icon: '⚔️', color: '#f87171' },
  { text: 'Auto Cron', icon: '⚙️', color: ARENA_VIOLET },
  { text: 'Top 16', icon: '🏅', color: '#facc15' },
  { text: 'Community', icon: '👥', color: '#34d399' },
  { text: 'Champion', icon: '🏆', color: ARENA_MAGENTA },
  { text: 'Fan Vote', icon: '🗳️', color: '#fb923c' },
];

function InkMarks({ tint, hero = false, foil = false }: { tint: string; hero?: boolean; foil?: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <View
        style={[
          styles.inkSpine,
          {
            backgroundColor: alpha(tint, hero ? 1 : 0.72),
            width: hero ? panel.spine + 1 : panel.spine,
          },
        ]}
      />
      <View
        style={[
          styles.inkSlash,
          hero && styles.heroSlash,
          {
            backgroundColor: alpha(ink.line, hero ? 0.72 : 0.38),
            width: hero ? 58 : 30,
            transform: [{ rotate: `${panel.slash}deg` }],
          },
        ]}
      />
      {foil ? (
        <View
          style={[
            styles.foilSlash,
            { backgroundColor: alpha(tint, 0.85), transform: [{ rotate: `${panel.slash}deg` }] },
          ]}
        />
      ) : null}
    </View>
  );
}

function countdownLabel(endsAt?: string | null): string | null {
  if (!endsAt) return null;
  const diff = new Date(endsAt).getTime() - Date.now();
  if (diff <= 0) return 'Voting closed';
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  if (days > 0) return `⏳ ${days}d ${hours}h left`;
  const minutes = Math.floor((diff % 3600000) / 60000);
  return `⏳ ${hours}h ${minutes}m left`;
}

function relativeDate(value?: string | null): string {
  if (!value) return 'Recently';
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'Recently';
  const days = Math.floor((Date.now() - time) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

function roundLabel(item: CharacterTournament): string {
  if (item.mode === 'qualifying') return 'Open Qualifying';
  if (item.status === 'upcoming') return `Round 1 of ${item.totalRounds || '—'}`;
  if (item.currentRound) return `Round ${item.currentRound} of ${item.totalRounds || '—'}`;
  return 'Elimination Stage';
}

/** Official uploaded poster when present; a neon arena poster otherwise. */
function ArenaPoster({
  item,
  style,
}: {
  item: CharacterTournament;
  style?: StyleProp<ViewStyle>;
}) {
  const meta = STATUS_META[item.status] || {
    label: item.status.toUpperCase(),
    color: ARENA_VIOLET,
    badge: '⚔️',
  };

  if (item.posterUrl) {
    return (
      <SafeImage
        uri={item.posterUrl}
        fallbackLabel={item.title}
        style={style}
        accessibilityLabel={item.title}
      />
    );
  }

  return (
    <View style={[styles.arenaPoster, style, { borderColor: alpha(meta.color, 0.45) }]}>
      <View style={[styles.posterOrb, styles.posterOrbLeft, { backgroundColor: alpha(ARENA_VIOLET, 0.5) }]} />
      <View style={[styles.posterOrb, styles.posterOrbRight, { backgroundColor: alpha(ARENA_CYAN, 0.42) }]} />
      <View style={styles.posterScan} />
      <Text style={styles.posterGlyph}>⚔️</Text>
      <Text style={[styles.posterKicker, { color: meta.color }]}>{meta.label}</Text>
      <Text style={styles.posterTitle} numberOfLines={2}>
        {item.title}
      </Text>
      <Text style={styles.posterFoot}>COMMUNITY BRACKET</Text>
    </View>
  );
}

type TabKey = 'live' | 'all' | 'history';
type ArenaMode = 'character' | 'anime';

export default function TournamentsScreen() {
  const insets = useSafeAreaInsets();
  const { tabBarHeight } = useTabBarMetrics();
  const navigation = useNavigation<any>();
  const { colors, isLaunch } = useTheme();

  const cached = useRef(getScreenCache<CharacterTournament[]>(TOURNAMENT_CACHE_KEY, TOURNAMENT_CACHE_TTL)).current;
  const [tournaments, setTournaments] = useState<CharacterTournament[]>(cached ?? []);
  const [activeTab, setActiveTab] = useState<TabKey>('live');
  const [arenaMode, setArenaMode] = useState<ArenaMode>('character');
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setClockTick] = useState(0);

  const fetchRemote = useCallback(async () => api.tournaments.list(), []);
  const loadCached = useCachedLoader<CharacterTournament[]>(
    TOURNAMENT_CACHE_KEY,
    fetchRemote,
    TOURNAMENT_CACHE_TTL
  );

  const fetchTournaments = useCallback(
    async (force = false) => {
      try {
        setError(null);
        const { data } = await loadCached(force);
        setTournaments(data);
      } catch (e: any) {
        setError(e?.message ? `Could not load anime tournaments: ${e.message}` : 'Could not load anime tournaments');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadCached]
  );

  const onRefresh = () => {
    setRefreshing(true);
    void fetchTournaments(true);
  };

  // A fresh snapshot is reused for short round-trips; pull-to-refresh or a
  // TTL expiry still picks up tournaments created on another device.
  useFocusEffect(
    useCallback(() => {
      void fetchTournaments();
      const timer = setInterval(() => setClockTick((tick) => tick + 1), 60_000);
      return () => clearInterval(timer);
    }, [fetchTournaments])
  );

  const primaryColor = isLaunch ? '#22d3ee' : colors.primary;

  const liveList = tournaments.filter(
    (t) => t.status === 'active' || t.status === 'qualifying' || t.status === 'upcoming'
  );
  const historyList = tournaments.filter(
    (t) => t.status === 'completed' || t.status === 'cancelled'
  );
  const featured = useMemo(() => {
    const priority: Record<string, number> = { active: 0, qualifying: 1, upcoming: 2 };
    return [...liveList].sort(
      (a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9)
    )[0] || null;
  }, [liveList]);
  const featuredMeta = featured
    ? STATUS_META[featured.status] || {
        label: featured.status.toUpperCase(),
        color: ARENA_VIOLET,
        badge: '⚔️',
      }
    : null;

  const displayedList =
    activeTab === 'live' ? liveList : activeTab === 'history' ? historyList : tournaments;

  // Contest-family destinations, matching the arena taxonomy.
  const openExplore = (key: (typeof EXPLORE_ITEMS)[number]['key']) => {
    if (key === 'battle') {
      navigation.navigate('StaticInfo', { page: 'web', title: 'Character Battle', webPath: '/characters/battle' });
    } else if (key === 'polls') {
      if (featured) {
        navigation.navigate('TournamentDetail', { id: featured.id, title: featured.title });
      } else {
        navigation.navigate('StaticInfo', { page: 'web', title: 'Character Polls', webPath: '/character-tournaments' });
      }
    } else if (key === 'contests') {
      navigation.navigate('Discover', { mode: 'contests' });
    } else {
      navigation.navigate('Games');
    }
  };

  const openTournament = (item: CharacterTournament) =>
    navigation.navigate('TournamentDetail', { id: item.id, title: item.title });

  const renderTournament = (item: CharacterTournament, index: number) => {
    const meta = STATUS_META[item.status] || {
      label: item.status.toUpperCase(),
      color: colors.textDim,
      badge: '⚔️',
    };
    const countdown = countdownLabel(
      item.mode === 'qualifying' ? item.qualifyingEndsAt : item.roundEndsAt
    );
    const hot = item.status === 'active' || item.status === 'qualifying';
    const contenders = item.characterCount || item.totalSlots || item.size || 0;
    const matches = item._count?.matches || 0;
    const cta =
      item.status === 'completed'
        ? 'View results'
        : item.status === 'qualifying'
          ? 'Vote now'
          : 'View bracket';

    return (
      <FadeInView
        delay={Math.min(index * 50, 300)}
        offset={18}
        duration={420}
        from={index % 2 ? 'right' : 'left'}
      >
        <PressableScale
          scaleTo={0.985}
          accessibilityLabel={`Open ${item.title}`}
          onPress={() => openTournament(item)}
          tint={meta.color}
        >
          <NeonSurface tint={meta.color} active={hot} style={styles.card}>
            <InkMarks tint={meta.color} foil={hot} />
            <View style={styles.cardTop}>
              <ArenaStatusPill label={meta.label} badge={meta.badge} color={meta.color} hot={hot} />
              {countdown ? <Text style={[styles.countdown, { color: colors.textMuted }]}>{countdown}</Text> : null}
            </View>

            <Text style={[styles.cardEyebrow, { color: ARENA_CYAN }]}>
              ✦ {item.mode === 'qualifying' ? 'Qualifying' : 'Bracket'}
            </Text>
            <ArenaPoster item={item} />
            <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
              {item.title}
            </Text>
            {item.creator?.username ? (
              <Text style={[styles.cardCreator, { color: colors.textDim }]}>@{item.creator.username}</Text>
            ) : null}

            <View style={styles.countRow}>
              <Text style={[styles.countValue, { color: meta.color }]}>{contenders}</Text>
              <Text style={[styles.countLabel, { color: colors.textMuted }]}>
                {item.mode === 'qualifying' ? 'candidates' : 'fighters'}
              </Text>
            </View>

            <View style={styles.checklist}>
              <View style={styles.checkRow}>
                <Text style={[styles.check, { color: hot ? ARENA_MAGENTA : ARENA_CYAN }]}>✓</Text>
                <Text style={[styles.checkText, { color: colors.textMuted }]}>{roundLabel(item)}</Text>
              </View>
              {matches > 0 ? (
                <View style={styles.checkRow}>
                  <Text style={[styles.check, { color: hot ? ARENA_MAGENTA : ARENA_CYAN }]}>✓</Text>
                  <Text style={[styles.checkText, { color: colors.textMuted }]}>
                    {matches} match{matches === 1 ? '' : 'es'} scheduled
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={[styles.cardFooter, { borderTopColor: alpha(colors.text, 0.08) }]}>
              <Text style={[styles.footerDate, { color: colors.textDim }]}>{relativeDate(item.createdAt)}</Text>
              <Text style={[styles.footerCta, { color: meta.color }]}>{cta} →</Text>
            </View>
          </NeonSurface>
        </PressableScale>
      </FadeInView>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <AmbientGlow tint={primaryColor} tintAlt={auraTint(1)} intensity={0.8} />
      {/* One vertical scroll owner: header, filters and cards all scroll together. */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: tabBarHeight + 16 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={primaryColor} />
        }
      >
        <View style={styles.topRow}>
          <View style={styles.liveTagRow}>
            <Text style={styles.liveTagEmoji}>⚔️</Text>
            <Text style={[styles.liveTagText, { color: primaryColor }]}>ANIME CHARACTER BATTLES</Text>
          </View>
          <PressableScale
            accessibilityLabel="Create tournament"
            onPress={() => navigation.navigate('TournamentCreate')}
            style={[styles.createBtn, { backgroundColor: primaryColor }]}
          >
            <View style={styles.stampSkew}>
              <Text style={styles.createBtnText}>＋ Create</Text>
            </View>
          </PressableScale>
        </View>

        <FadeInView delay={0} offset={10} from="right">
          <ArenaNeonFrame accent={ARENA_MAGENTA} secondary={ARENA_CYAN} style={styles.heroFrame}>
            <InkMarks tint={ARENA_MAGENTA} hero foil />
            <View style={styles.heroContent}>
              <ArenaConsoleLabel label="🏆 Community Bracket" accent={ARENA_CYAN} />
              <Text style={[styles.heroTitle, { color: colors.text }]}>Character Tournaments</Text>
              <Text style={[styles.heroSubtitle, { color: colors.textMuted }]}>
                Crown the ultimate anime character. Create a bracket, rally votes, and see who takes the title.
              </Text>
              <ArenaStatPills items={HERO_STATS} />
              <ArenaTags items={HERO_TAGS} />
            </View>
            <ArenaTicker items={HUB_TICKER} accent={ARENA_MAGENTA} />
          </ArenaNeonFrame>
        </FadeInView>

        {/* Featured battle: the arena's main event, not just another row. */}
        {featured && featuredMeta ? (
          <FadeInView delay={60} offset={12} from="up">
            <PressableScale
              scaleTo={0.99}
              accessibilityLabel={`Enter ${featured.title}`}
              onPress={() => openTournament(featured)}
              style={styles.featuredWrap}
              tint={featuredMeta.color}
            >
              <ArenaNeonFrame
                accent={featuredMeta.color}
                secondary={ARENA_CYAN}
                style={styles.featuredFrame}
              >
                <InkMarks tint={featuredMeta.color} foil />
                <View pointerEvents="none" style={styles.featuredMedia}>
                  <ArenaPoster item={featured} style={styles.featuredPoster} />
                  <View style={styles.featuredScrim} />
                </View>
                <View style={styles.featuredContent}>
                  <View pointerEvents="none" style={styles.featuredRank}>
                    <Text style={styles.featuredRankText}>01</Text>
                  </View>
                  <View style={styles.featuredTop}>
                    <ArenaConsoleLabel
                      label={`${featuredMeta.badge} ${featuredMeta.label}`}
                      accent={featuredMeta.color}
                    />
                    <View
                      style={[
                        styles.featuredCountdownPill,
                        {
                          borderColor: alpha(featuredMeta.color, 0.45),
                          backgroundColor: alpha(colors.background, 0.72),
                        },
                      ]}
                    >
                      <Text style={[styles.featuredCountdown, { color: featuredMeta.color }]}>
                        {countdownLabel(
                          featured.mode === 'qualifying'
                            ? featured.qualifyingEndsAt
                            : featured.roundEndsAt
                        ) || 'Voting open'}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.featuredTitle, { color: colors.text }]} numberOfLines={2}>
                    {featured.title}
                  </Text>
                  <Text style={[styles.featuredSubtitle, { color: colors.textMuted }]}>
                    {featured.mode === 'qualifying'
                      ? `${featured.characterCount || featured.size} candidates · top ${featured.bracketSize || 16} advance`
                      : `${featured.characterCount || featured.size} fighters · single elimination`}
                  </Text>
                  <View style={styles.featuredMetaRow}>
                    <View style={[styles.featuredMetaChip, { borderColor: alpha(featuredMeta.color, 0.4) }]}>
                      <Text style={[styles.featuredMetaChipText, { color: featuredMeta.color }]}>
                        {roundLabel(featured).toUpperCase()}
                      </Text>
                    </View>
                    <View style={[styles.featuredMetaChip, { borderColor: alpha(ARENA_CYAN, 0.4) }]}>
                      <Text style={[styles.featuredMetaChipText, { color: ARENA_CYAN }]}>
                        {featured.mode === 'qualifying' ? 'FAN VOTE' : '1V1 BATTLES'}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.featuredCtaBtn,
                      {
                        backgroundColor: featuredMeta.color,
                        shadowColor: featuredMeta.color,
                      },
                    ]}
                  >
                    <View style={styles.stampSkew}>
                      <Text style={styles.featuredCtaText}>Enter arena →</Text>
                    </View>
                  </View>
                </View>
              </ArenaNeonFrame>
            </PressableScale>
          </FadeInView>
        ) : null}

        {/* Tab filters */}
        <FadeInView delay={90} style={styles.tabBar}>
          {[
            { key: 'live' as TabKey, label: '🔥 Live Battles', count: liveList.length },
            { key: 'history' as TabKey, label: '👑 Champions', count: historyList.length },
            { key: 'all' as TabKey, label: '🌐 All Events', count: tournaments.length },
          ].map((tab) => {
            const active = activeTab === tab.key;
            return (
              <PressableScale
                key={tab.key}
                style={[
                  styles.tabBtn,
                  active
                    ? { backgroundColor: ARENA_MAGENTA, borderColor: ARENA_MAGENTA }
                    : { backgroundColor: alpha(colors.surface, 0.75), borderColor: colors.border },
                ]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={[styles.tabBtnText, { color: active ? '#FFFFFF' : colors.textMuted }]}>
                  {tab.label} ({tab.count})
                </Text>
              </PressableScale>
            );
          })}
        </FadeInView>

        {/* Arena mode switch */}
        <FadeInView delay={95} style={{ flexDirection:'row', gap:10, paddingHorizontal: spacing.md, marginTop: spacing.sm }}>
          {([
            { key:'character', label:'Character Arena', icon:'??' },
            { key:'anime', label:'Anime / VA Arena', icon:'??' },
          ] as {key:ArenaMode;label:string;icon:string}[]).map((m)=>{
            const active = arenaMode===m.key;
            return (
              <PressableScale key={m.key} onPress={()=>setArenaMode(m.key)} tint={active?ARENA_CYAN:ARENA_VIOLET}
                style={[styles.tabBtn,{flex:1, marginRight:0, borderColor: active?alpha(ARENA_CYAN,0.65):alpha(colors.border,0.9), backgroundColor: active?alpha(ARENA_CYAN,0.16):alpha(colors.surface,0.7)}]}>
                <Text style={[styles.tabBtnText,{color: active?ARENA_CYAN:colors.textMuted}]}>{m.icon} {m.label}</Text>
              </PressableScale>
            );
          })}
        </FadeInView>

        {arenaMode === 'anime' ? (
          <FadeInView delay={120} style={{ paddingHorizontal: spacing.md, marginTop: spacing.md }}>
            <NeonSurface tint={ARENA_VIOLET} active style={{ padding: spacing.md, borderRadius: 20 }}>
              <Text style={[styles.exploreTitle,{color:ARENA_VIOLET, marginBottom:8}]}>ANIME / MOVIE / VOICE ARTIST BATTLES</Text>
              <Text style={{color:colors.textMuted, fontSize:12, lineHeight:18, marginBottom:12}}>
                Character tournaments ke saath-saath yahan anime series, movies, aur voice artists (Japanese / Hindi / Tamil) ke polls & battles explore karo.
              </Text>
              {[
                {label:'Anime Series Polls', sub:'Best series / season faceoffs', icon:'??', onPress:()=>navigation.navigate('Polls')},
                {label:'Anime Movie Battles', sub:'Movie vs movie community picks', icon:'??', onPress:()=>navigation.navigate('Browse', { sort:'POPULARITY_DESC', title:'Anime Movies' })},
                {label:'Voice Artist Battles', sub:'Japanese / Hindi / Tamil VA faceoffs', icon:'???', onPress:()=>navigation.navigate('Polls')},
                {label:'Character Polls', sub:'Dream brackets & fan votes', icon:'???', onPress:()=>navigation.navigate('Polls')},
              ].map((x)=> (
                <PressableScale key={x.label} onPress={x.onPress} tint={ARENA_CYAN}
                  style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:12,paddingHorizontal:12,borderRadius:14,borderWidth:1,borderColor:alpha(ARENA_CYAN,0.18),backgroundColor:alpha(colors.surface,0.55),marginBottom:10}}>
                  <Text style={{fontSize:20}}>{x.icon}</Text>
                  <View style={{flex:1}}>
                    <Text style={{color:colors.text,fontWeight:'800',fontSize:14}}>{x.label}</Text>
                    <Text style={{color:colors.textDim,fontSize:11,marginTop:2}}>{x.sub}</Text>
                  </View>
                  <Text style={{color:ARENA_CYAN,fontWeight:'800'}}>?</Text>
                </PressableScale>
              ))}
              <Text style={{color:colors.textDim,fontSize:11,lineHeight:16,marginTop:4}}>
                Tip: Polls page par vote karo. New anime/VA tournament types backend support ke saath automatically yahan show honge.
              </Text>
            </NeonSurface>
          </FadeInView>
        ) : null}

        {/* Explore this feature */}
        <FadeInView delay={120} style={styles.exploreSection}>
          <Text style={[styles.exploreTitle, { color: ARENA_CYAN }]}>EXPLORE THIS FEATURE</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.exploreRow}
          >
            {EXPLORE_ITEMS.map((item, index) => (
              <FadeInView
                key={item.key}
                delay={140 + index * 50}
                offset={10}
                from={index % 2 ? 'right' : 'left'}
              >
                <PressableScale
                  accessibilityLabel={`Explore ${item.label}`}
                  onPress={() => openExplore(item.key)}
                  tint={item.tint}
                  style={[
                    styles.exploreCard,
                    { backgroundColor: alpha(colors.surface, 0.8), borderColor: alpha(item.tint, 0.45) },
                  ]}
                >
                  <InkMarks tint={item.tint} />
                  <View style={[styles.exploreIcon, { backgroundColor: alpha(item.tint, 0.16) }]}>
                    <Text style={styles.exploreEmoji}>{item.icon}</Text>
                  </View>
                  <View style={styles.exploreCopy}>
                    <Text style={[styles.exploreLabel, { color: colors.text }]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={[styles.exploreSub, { color: colors.textMuted }]} numberOfLines={2}>
                      {item.sub}
                    </Text>
                  </View>
                  <Text style={[styles.exploreArrow, { color: item.tint }]}>›</Text>
                </PressableScale>
              </FadeInView>
            ))}
          </ScrollView>
        </FadeInView>

        {/* Tournaments List — inside the same ScrollView as the header. */}
        {loading && tournaments.length === 0 ? (
          <FadeInView style={[styles.emptyBox, { backgroundColor: alpha(colors.surface, 0.7) }]}>
            <ActivityIndicator size="large" color={ARENA_CYAN} />
            <Text style={[styles.emptySub, { color: colors.textMuted }]}>Loading the arena…</Text>
          </FadeInView>
        ) : error && tournaments.length === 0 ? (
          <ErrorView message={error} onRetry={fetchTournaments} />
        ) : displayedList.length === 0 ? (
          <FadeInView style={[styles.emptyBox, { backgroundColor: alpha(colors.surface, 0.7) }]}>
            <ArenaNeonFrame accent={ARENA_VIOLET} secondary={ARENA_CYAN} corners={false} style={styles.emptyFrame}>
              <View style={styles.emptyInner}>
                <Text style={styles.emptyEmoji}>🏆</Text>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>No events in this category</Text>
                <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                  Check back soon or view active tournaments.
                </Text>
              </View>
            </ArenaNeonFrame>
          </FadeInView>
        ) : (
          <View style={styles.cardGrid}>{displayedList.map(renderTournament)}</View>
        )}

        <AdBanner placement="tournaments-top" size="banner" />
      </ScrollView>
    </View>
  );
}

const styles = themed(() => ({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  liveTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveTagEmoji: { fontSize: 13 },
  liveTagText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  createBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: 42,
    justifyContent: 'center',
    borderRadius: borderRadius.md,
    shadowColor: ARENA_MAGENTA,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: fontSize.xs,
    fontWeight: '900',
  },
  stampSkew: {
    transform: [{ skewX: '-8deg' }],
  },
  inkSpine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  inkSlash: {
    position: 'absolute',
    top: 9,
    right: 12,
    height: 2,
    borderRadius: 1,
  },
  heroSlash: {
    top: 14,
    right: 22,
    height: 3,
  },
  foilSlash: {
    position: 'absolute',
    top: 20,
    right: 6,
    width: 46,
    height: 1,
    opacity: 0.8,
  },
  heroFrame: {
    marginHorizontal: spacing.md,
  },
  heroContent: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  heroTitle: {
    marginTop: spacing.sm,
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: alpha(ARENA_VIOLET, 0.9),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  heroSubtitle: {
    marginTop: spacing.sm,
    fontSize: fontSize.xs,
    lineHeight: 18,
    textAlign: 'center',
  },
  featuredWrap: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  featuredFrame: {
    borderRadius: borderRadius.lg,
  },
  featuredMedia: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
  },
  featuredPoster: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    marginTop: 0,
    borderRadius: borderRadius.lg,
    opacity: 0.92,
  },
  featuredScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 6, 12, 0.7)',
  },
  featuredContent: {
    position: 'relative',
    zIndex: 2,
    padding: spacing.md,
  },
  featuredRank: {
    position: 'absolute',
    right: spacing.sm,
    bottom: -12,
    zIndex: 0,
    transform: [{ skewX: '-8deg' }],
  },
  featuredRankText: {
    color: alpha(ARENA_CYAN, 0.16),
    fontSize: 76,
    fontWeight: '900',
  },
  featuredTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  featuredCountdownPill: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  featuredCountdown: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  featuredTitle: {
    marginTop: spacing.md,
    fontSize: 22,
    fontWeight: '900',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  featuredSubtitle: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
  },
  featuredMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  featuredMetaChip: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: 'rgba(8, 8, 14, 0.55)',
  },
  featuredMetaChipText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  featuredCtaBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.full,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 6,
  },
  featuredCtaText: {
    color: '#FFFFFF',
    fontSize: fontSize.xs,
    fontWeight: '900',
  },
  tabBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  tabBtn: {
    flex: 1,
    minHeight: 42,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnText: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  exploreSection: {
    marginTop: spacing.md,
  },
  exploreTitle: {
    paddingHorizontal: spacing.md,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginBottom: spacing.sm,
  },
  exploreRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  exploreCard: {
    position: 'relative',
    width: 190,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  exploreIcon: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exploreEmoji: { fontSize: 18 },
  exploreCopy: { flex: 1 },
  exploreLabel: { fontSize: fontSize.xs, fontWeight: '800' },
  exploreSub: { fontSize: 12, marginTop: 2 },
  exploreArrow: { fontSize: 18, fontWeight: '900' },
  cardGrid: {
    paddingHorizontal: spacing.md,
    gap: spacing.md,
    marginTop: spacing.md,
  },
  card: {
    position: 'relative',
    overflow: 'hidden',
    padding: spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  countdown: { fontSize: 12, fontWeight: '700' },
  cardEyebrow: {
    marginTop: spacing.sm,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  arenaPoster: {
    width: '100%',
    height: 120,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: colors.surfaceLight,
    marginTop: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  posterOrb: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  posterOrbLeft: { left: -48, top: -38 },
  posterOrbRight: { right: -48, bottom: -42 },
  posterScan: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.025)',
  },
  posterGlyph: {
    fontSize: 30,
    textShadowColor: alpha(ARENA_MAGENTA, 0.9),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  posterKicker: {
    marginTop: 6,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  posterTitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },
  posterFoot: {
    position: 'absolute',
    bottom: 8,
    color: colors.textDim,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  cardTitle: {
    marginTop: spacing.sm,
    fontSize: fontSize.md,
    fontWeight: '900',
  },
  cardCreator: { marginTop: 2, fontSize: 12 },
  countRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: spacing.sm,
  },
  countValue: {
    fontSize: 30,
    fontWeight: '900',
    textShadowColor: alpha(ARENA_VIOLET, 0.7),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  countLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  checklist: { gap: 5, marginTop: spacing.sm },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  check: { fontSize: 12, fontWeight: '900' },
  checkText: { fontSize: fontSize.xs },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginTop: spacing.md,
  },
  footerDate: { fontSize: 12 },
  footerCta: { fontSize: fontSize.xs, fontWeight: '900' },
  emptyBox: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 180,
  },
  emptyFrame: {
    width: '100%',
    borderRadius: borderRadius.md,
  },
  emptyInner: {
    alignItems: 'center',
    padding: spacing.md,
  },
  emptyEmoji: { fontSize: 36, marginBottom: spacing.sm },
  emptyTitle: { fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: 12, marginTop: 6, textAlign: 'center' },
}));
