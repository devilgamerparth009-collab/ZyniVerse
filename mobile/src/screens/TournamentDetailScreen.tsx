import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearScreenCache, getScreenCache, setScreenCache } from '../utils/screenCache';
import { colors, spacing, fontSize, borderRadius, themed } from '../theme';
import { alpha, auraTint, ink, panel } from '../theme/cinematic';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api } from '../services/api';
import { CharacterTournamentDetail, TournamentMatch, TournamentParticipant } from '../types';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import {
  ArenaConsoleLabel,
  ArenaNeonFrame,
  ArenaStatPills,
  ArenaStatusPill,
  ArenaTags,
  ArenaTicker,
  ArenaVoteBar,
  ARENA_AMBER,
  ARENA_CYAN,
  ARENA_GREEN,
  ARENA_MAGENTA,
  ARENA_VIOLET,
} from '../components/cinematic/Arena';
import ErrorView from '../components/ErrorView';
import FadeInView from '../components/FadeInView';
import LoadingSpinner from '../components/LoadingSpinner';
import PressableScale from '../components/PressableScale';
import SafeImage from '../components/SafeImage';

const STATUS_META: Record<string, { label: string; color: string; badge: string }> = {
  qualifying: { label: 'QUALIFYING', color: ARENA_CYAN, badge: '⚡' },
  active: { label: 'LIVE', color: ARENA_MAGENTA, badge: '🔥' },
  upcoming: { label: 'UPCOMING', color: ARENA_AMBER, badge: '⏳' },
  completed: { label: 'COMPLETED', color: ARENA_GREEN, badge: '👑' },
  cancelled: { label: 'CANCELLED', color: '#ef4444', badge: '⛔' },
};

const DETAIL_TICKER = [
  { text: 'Qualifying Open', icon: '⚡', color: '#f87171' },
  { text: '1v1 Battles', icon: '⚔️', color: '#facc15' },
  { text: 'Auto Cron', icon: '🕛', color: '#f472b6' },
  { text: 'Top 16', icon: '🎯', color: '#a78bfa' },
  { text: 'Community', icon: '🤝', color: ARENA_CYAN },
  { text: 'Champion', icon: '👑', color: ARENA_GREEN },
  { text: 'Dream 16', icon: '🌟', color: '#60a5fa' },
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

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function AnimatedCount({
  value,
  color,
  style,
}: {
  value: number;
  color: string;
  style?: any;
}) {
  const reducedMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (reducedMotion) {
      setShown(value);
      progress.setValue(value);
      return;
    }
    const id = progress.addListener(({ value: current }) => setShown(Math.round(current)));
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: value,
      duration: 720,
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
      progress.removeListener(id);
    };
  }, [progress, reducedMotion, value]);

  return (
    <Text style={[{ color }, style]} accessibilityLabel={`${value.toLocaleString()} votes`}>
      {shown.toLocaleString()}
    </Text>
  );
}

function Countdown({ endsAt }: { endsAt?: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  let text = '🏆 Voting open';
  if (endsAt) {
    const diff = new Date(endsAt).getTime() - now;
    if (diff <= 0) {
      text = '🏆 Qualifying has closed';
    } else {
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      text = d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
    }
  }
  return <Text style={styles.countdownValue}>{text}</Text>;
}

function chunkPairs<T>(items: T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

function roundNumber(group: { label: string; matches: TournamentMatch[] }, index: number): number {
  const value = group.matches[0]?.round;
  return typeof value === 'number' && value > 0 ? value : index + 1;
}

/** Reuse the uploaded event poster, or build one from real participants. */
function TournamentArtwork({
  tournament,
  style,
}: {
  tournament: CharacterTournamentDetail['tournament'];
  style?: StyleProp<ViewStyle>;
}) {
  const meta = STATUS_META[tournament.status] || {
    label: tournament.status.toUpperCase(),
    color: ARENA_VIOLET,
    badge: '⚔️',
  };

  if (tournament.posterUrl) {
    return (
      <SafeImage
        uri={tournament.posterUrl}
        style={style}
        fallbackLabel={tournament.title}
        resizeMode="cover"
        accessibilityLabel={tournament.title}
      />
    );
  }

  const featured = (tournament.participants || []).find(
    (item) => item.franchiseCover || item.charImage
  );
  const image = featured?.franchiseCover || featured?.charImage;

  return (
    <View style={[styles.artwork, style, { borderColor: alpha(meta.color, 0.5) }]}>
      {image ? (
        <SafeImage
          uri={image}
          style={StyleSheet.absoluteFillObject}
          fallbackLabel={featured?.charName || tournament.title}
          blurRadius={12}
          resizeMode="cover"
        />
      ) : null}
      <View style={styles.artworkScrim} />
      <Text style={[styles.artworkKicker, { color: meta.color }]}>{meta.label}</Text>
      <Text style={styles.artworkGlyph}>⚔️</Text>
      <Text style={styles.artworkTitle} numberOfLines={3}>
        {tournament.title}
      </Text>
      <Text style={styles.artworkFoot}>
        {(tournament.participants || []).length} FIGHTERS · LIVE ARENA
      </Text>
    </View>
  );
}

export default function TournamentDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const primaryAccent = isLaunch ? ARENA_CYAN : colors.primary;
  const tournamentId: string = route.params?.id;
  const cacheKey = useMemo(() => `tournament:${tournamentId}`, [tournamentId]);

  const [detail, setDetail] = useState<CharacterTournamentDetail | null>(null);
  const [myPollVote, setMyPollVote] = useState<string | null>(null);
  const [myVotes, setMyVotes] = useState<Record<string, 'A' | 'B'>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [votingFor, setVotingFor] = useState<string | null>(null);
  const [votingMatch, setVotingMatch] = useState<string | null>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [participantSearch, setParticipantSearch] = useState('');
  const [roundChoice, setRoundChoice] = useState<{ round: number; during: number } | null>(null);

  const fetchData = useCallback(
    async (force = false) => {
      const cached = force
        ? null
        : getScreenCache<{ detail: CharacterTournamentDetail; myPollVote: string | null }>(
            cacheKey,
            2 * 60_000
          );
      if (cached) {
        setDetail(cached.detail);
        setMyPollVote(cached.myPollVote ?? null);
        setMyVotes(cached.detail.myVotes || {});
        setLoading(false);
      }
      try {
        setError(null);
        const [d, poll] = await Promise.all([
          api.tournaments.detail(tournamentId),
          api.tournaments
            .pollVoteGet(tournamentId)
            .catch(() => ({ myPollVote: null as string | null })),
        ]);
        setDetail(d);
        setMyPollVote(poll.myPollVote ?? null);
        setMyVotes(d.myVotes || {});
        setScreenCache(cacheKey, { detail: d, myPollVote: poll.myPollVote ?? null });
      } catch (e: any) {
        if (force || !getScreenCache(cacheKey)) {
          setError(e?.message ? `Could not load tournament: ${e.message}` : 'Could not load tournament');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [cacheKey, tournamentId]
  );

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData(true);
  };

  const castVote = async (participantId: string) => {
    if (votingFor) return;
    setVotingFor(participantId);
    try {
      await api.tournaments.pollVoteCast(tournamentId, participantId);
      clearScreenCache(cacheKey);
      setMyPollVote(participantId);
      await fetchData(true);
    } catch (e: any) {
      Alert.alert('Vote failed', e?.message || 'Could not cast your vote');
    } finally {
      setVotingFor(null);
    }
  };

  /** Apply server-authoritative (or optimistic) counts to both round and flat lists. */
  const applyMatchCounts = (
    matchId: string,
    votesA: number,
    votesB: number,
    choice?: 'A' | 'B'
  ) => {
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            rounds: prev.rounds.map((round) => ({
              ...round,
              matches: round.matches.map((m) =>
                m.id === matchId ? { ...m, votesA, votesB } : m
              ),
            })),
            matches: prev.matches.map((m) =>
              m.id === matchId ? { ...m, votesA, votesB } : m
            ),
          }
        : prev
    );
    if (choice) setMyVotes((prev) => ({ ...prev, [matchId]: choice }));
  };

  const castMatchVote = async (match: TournamentMatch, choice: 'A' | 'B') => {
    if (votingMatch || myVotes[match.id]) return;
    const before = detail;
    setVotingMatch(match.id);
    setVoteError(null);
    applyMatchCounts(
      match.id,
      match.votesA + (choice === 'A' ? 1 : 0),
      match.votesB + (choice === 'B' ? 1 : 0),
      choice
    );
    try {
      const result = await api.tournaments.matchVote(tournamentId, match.id, choice);
      applyMatchCounts(match.id, result.votesA, result.votesB, choice);
      clearScreenCache(cacheKey);
    } catch (e: any) {
      setDetail(before);
      setMyVotes(before?.myVotes || {});
      setVoteError(e?.message || 'Could not cast your vote');
    } finally {
      setVotingMatch(null);
    }
  };

  const runCreatorAction = async (action: 'start' | 'finalizeQualifying' | 'finalize') => {
    if (managing) return;
    const labels = {
      start: { title: 'Start this bracket?', body: 'Voting opens for every fan in the arena.' },
      finalizeQualifying: {
        title: 'Close qualifying now?',
        body: 'The top candidates move into the bracket for everyone.',
      },
      finalize: { title: 'Finalize this round?', body: 'Winners advance and the next round is created.' },
    };
    Alert.alert(labels[action].title, labels[action].body, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        onPress: async () => {
          setManaging(action);
          try {
            if (action === 'start') await api.tournaments.start(tournamentId);
            else if (action === 'finalizeQualifying')
              await api.tournaments.finalizeQualifying(tournamentId);
            else await api.tournaments.finalize(tournamentId);
            clearScreenCache(cacheKey);
            await fetchData(true);
          } catch (e: any) {
            Alert.alert('Could not update', e?.message || 'Please try again.');
          } finally {
            setManaging(null);
          }
        },
      },
    ]);
  };

  const tournament = detail?.tournament;
  const meta = tournament
    ? STATUS_META[tournament.status] || { label: tournament.status.toUpperCase(), color: colors.textDim, badge: '⚔️' }
    : null;
  const rounds = detail?.rounds || [];

  const sortedParticipants = useMemo(() => {
    if (!detail) return [];
    return [...detail.tournament.participants].sort(
      (a, b) => (b.pollVotes || 0) - (a.pollVotes || 0)
    );
  }, [detail]);

  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q) return sortedParticipants;
    return sortedParticipants.filter((item) =>
      (item.charName || '').toLowerCase().includes(q)
    );
  }, [participantSearch, sortedParticipants]);

  const champion = useMemo(() => {
    if (!detail || tournament?.status !== 'completed') return null;
    for (let i = rounds.length - 1; i >= 0; i -= 1) {
      const winner = rounds[i]?.matches?.[0]?.winner;
      if (winner) return winner;
    }
    return null;
  }, [detail, rounds, tournament?.status]);

  const shownRoundNumber = useMemo(() => {
    if (!rounds.length) return 1;
    const locked = roundChoice && roundChoice.during === tournament?.currentRound ? roundChoice.round : null;
    if (locked && rounds.some((group, index) => roundNumber(group, index) === locked)) return locked;
    const requested = tournament?.currentRound || 1;
    const current = rounds.find(
      (group, index) => roundNumber(group, index) === requested
    );
    if (current) return requested;
    return roundNumber(rounds[0], 0);
  }, [roundChoice, rounds, tournament?.currentRound]);

  const shownRound =
    rounds.find((group, index) => roundNumber(group, index) === shownRoundNumber) || rounds[0];
  const isLiveRound = tournament?.status === 'active' && shownRoundNumber === tournament.currentRound;

  if (loading) return <LoadingSpinner fullScreen />;
  if (error && !detail) return <ErrorView message={error} onRetry={() => fetchData(true)} />;
  if (!detail || !tournament || !meta)
    return <ErrorView message="Tournament not found" onRetry={() => fetchData(true)} />;

  const isQualifying = tournament.mode === 'qualifying';

  const renderParticipant = (item: TournamentParticipant, index: number) => {
    const rank = index + 1;
    const voted = myPollVote === item.id;
    const votes = item.pollVotes || 0;
    const accent = rank <= 3 ? ARENA_GREEN : rank <= 16 ? ARENA_CYAN : colors.textDim;
    const busy = votingFor === item.id;
    const backdrop = item.franchiseCover || item.charImage;
    const portrait = item.charImage || item.franchiseCover;

    return (
      <FadeInView
        key={item.id}
        delay={Math.min(index * 35, 260)}
        offset={14}
        duration={380}
        style={styles.participantWrap}
      >
        <ArenaNeonFrame
          accent={accent}
          secondary={rank <= 3 ? ARENA_MAGENTA : ARENA_CYAN}
          active={rank <= 3 || voted}
          corners={rank <= 3}
          style={styles.participantFrame}
        >
          <InkMarks tint={accent} foil={rank <= 3 || voted} />
          <View style={styles.participantVisual}>
            {backdrop ? (
              <SafeImage
                uri={backdrop}
                style={styles.participantBackdrop}
                fallbackLabel={item.charName}
                blurRadius={10}
                resizeMode="cover"
              />
            ) : null}
            <View style={styles.participantScrim} />
            <View style={[styles.portraitFrame, { borderColor: alpha(accent, 0.75) }]}>
              <SafeImage
                uri={portrait}
                style={styles.portraitImage}
                fallbackLabel={item.charName}
                resizeMode="cover"
              />
            </View>
            <View style={styles.participantGlowBottom} />
          </View>
          <View style={styles.participantBody}>
            <Text style={[styles.participantName, { color: colors.text }]} numberOfLines={2}>
              {item.charName}
            </Text>
            <View style={styles.voteCountRow}>
              <AnimatedCount value={votes} color={accent} style={styles.participantVotes} />
              <Text style={[styles.voteCountLabel, { color: colors.textDim }]}>
                {votes === 1 ? 'vote' : 'votes'}
              </Text>
            </View>
            <ArenaVoteBar
              value={votes}
              max={Math.max(detail.totalVotes, votes, 1)}
              color={accent}
            />
            <PressableScale
              scaleTo={0.97}
              accessibilityLabel={voted ? `Voted for ${item.charName}` : `Vote for ${item.charName}`}
              disabled={!!myPollVote || busy}
              onPress={() => castVote(item.id)}
              style={[
                styles.voteCta,
                voted
                  ? { borderColor: alpha(ARENA_GREEN, 0.55), backgroundColor: alpha(ARENA_GREEN, 0.14) }
                  : { borderColor: alpha(accent, 0.75), backgroundColor: alpha(accent, 0.22) },
                myPollVote && !voted ? styles.voteCtaMuted : null,
              ]}
            >
              <View style={styles.stampSkew}>
                <Text
                  style={[
                    styles.voteCtaText,
                    { color: voted ? ARENA_GREEN : myPollVote ? colors.textDim : '#ffffff' },
                  ]}
                >
                  {busy ? 'Voting…' : voted ? '✓ Voted' : myPollVote ? 'One vote used' : 'Vote'}
                </Text>
              </View>
            </PressableScale>
          </View>
        </ArenaNeonFrame>
        <View
          style={[
            styles.rankBadge,
            {
              borderColor: alpha(accent, 0.8),
              backgroundColor: rank <= 3 ? accent : alpha(colors.background, 0.92),
            },
          ]}
        >
          <Text style={[styles.rankText, { color: rank <= 3 ? '#0a0a0f' : accent }]}>#{rank}</Text>
        </View>
        {voted ? (
          <View style={styles.votedRibbon}>
            <Text style={styles.votedRibbonText}>✓ YOUR PICK</Text>
          </View>
        ) : null}
      </FadeInView>
    );
  };

  const renderDuelSide = (match: TournamentMatch, side: 'A' | 'B', index: number) => {
    const participant = side === 'A' ? match.charA : match.charB;
    const votes = side === 'A' ? match.votesA : match.votesB;
    const total = match.votesA + match.votesB;
    const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
    const color = side === 'A' ? ARENA_CYAN : ARENA_MAGENTA;
    const isWinner = !!match.winnerId && match.winnerId === participant?.id;
    const loser = !!match.winnerId && !isWinner;
    const myChoice = myVotes[match.id];
    const busy = votingMatch === match.id;
    const canVote =
      tournament.status === 'active' &&
      match.round === tournament.currentRound &&
      !!match.charA &&
      !!match.charB &&
      !match.winnerId &&
      !myChoice &&
      !busy;

    let cta = 'Voting closed';
    if (isWinner) cta = 'Advanced';
    else if (loser) cta = 'Eliminated';
    else if (myChoice === side) cta = '✓ Voted';
    else if (myChoice) cta = 'Already voted';
    else if (busy) cta = 'Voting…';
    else if (canVote) cta = 'Vote';

    if (!participant) {
      return (
        <View key={`${match.id}_${side}`} style={styles.duelSidePlaceholder}>
          <Text style={styles.placeholderEmoji}>🎴</Text>
          <Text style={[styles.duelName, { color: colors.textDim }]}>To be decided</Text>
        </View>
      );
    }

    const backdrop = participant.franchiseCover || participant.charImage;
    const portrait = participant.charImage || participant.franchiseCover;

    return (
      <FadeInView
        key={`${match.id}_${side}`}
        delay={Math.min(index * 70, 280)}
        offset={16}
        duration={420}
        from={side === 'A' ? 'left' : 'right'}
        style={styles.duelSideWrap}
      >
        <ArenaNeonFrame
          accent={isWinner ? ARENA_GREEN : color}
          secondary={side === 'A' ? ARENA_VIOLET : ARENA_CYAN}
          active={canVote || isWinner}
          style={[styles.duelSide, loser ? styles.duelSideLoser : null]}
        >
          <InkMarks tint={isWinner ? ARENA_GREEN : color} foil={isWinner || myChoice === side} />
          {isWinner ? (
            <View style={styles.advancedBadge}>
              <Text style={styles.advancedBadgeText}>👑 ADVANCED</Text>
            </View>
          ) : null}
          <View style={styles.duelVisual}>
            {backdrop ? (
              <SafeImage
                uri={backdrop}
                style={styles.duelBackdrop}
                fallbackLabel={participant.charName}
                blurRadius={12}
                resizeMode="cover"
              />
            ) : null}
            <View style={styles.duelScrim} />
            <View style={[styles.duelPortraitFrame, { borderColor: alpha(color, 0.8) }]}>
              <SafeImage
                uri={portrait}
                style={styles.duelPortrait}
                fallbackLabel={participant.charName}
                resizeMode="cover"
              />
            </View>
          </View>
          <View style={styles.duelBody}>
            <Text style={[styles.duelName, { color: colors.text }]} numberOfLines={2}>
              {participant.charName}
            </Text>
            <View style={styles.voteCountRow}>
              <AnimatedCount value={votes} color={color} style={styles.duelVotes} />
              <Text style={[styles.voteCountLabel, { color: colors.textDim }]}>
                {votes === 1 ? 'vote' : 'votes'} · {pct}%
              </Text>
            </View>
            <ArenaVoteBar value={votes} max={Math.max(total, 1)} color={isWinner ? ARENA_GREEN : color} />
            <PressableScale
              scaleTo={0.97}
              accessibilityLabel={`Vote for ${participant.charName}`}
              disabled={!canVote}
              onPress={() => castMatchVote(match, side)}
              style={[
                styles.voteCta,
                isWinner || myChoice === side
                  ? { borderColor: alpha(ARENA_GREEN, 0.55), backgroundColor: alpha(ARENA_GREEN, 0.14) }
                  : { borderColor: alpha(color, 0.7), backgroundColor: alpha(color, 0.2) },
                !canVote ? styles.voteCtaMuted : null,
              ]}
            >
              <View style={styles.stampSkew}>
                <Text
                  style={[
                    styles.voteCtaText,
                    {
                      color:
                        isWinner || myChoice === side
                          ? ARENA_GREEN
                          : canVote
                            ? '#ffffff'
                            : colors.textDim,
                    },
                  ]}
                >
                  {cta}
                </Text>
              </View>
            </PressableScale>
          </View>
        </ArenaNeonFrame>
      </FadeInView>
    );
  };

  const renderMatch = (match: TournamentMatch, index: number) => {
    const total = match.votesA + match.votesB;
    const winnerName = match.winner?.charName;
    return (
      <FadeInView key={match.id} delay={Math.min(index * 55, 260)} offset={18} from="up">
        <ArenaNeonFrame
          accent={isLiveRound ? ARENA_MAGENTA : ARENA_VIOLET}
          secondary={ARENA_CYAN}
          active={isLiveRound}
          corners={false}
          style={styles.matchFrame}
        >
          <InkMarks tint={isLiveRound ? ARENA_MAGENTA : ARENA_VIOLET} foil={isLiveRound} />
          <View style={styles.matchMetaRow}>
            <Text style={[styles.matchMeta, { color: colors.textDim }]}>
              {shownRound?.label || `Round ${shownRoundNumber}`} · Match {match.position}
            </Text>
            <Text style={[styles.matchTotal, { color: colors.textMuted }]}>{total} votes</Text>
          </View>
          <View style={styles.matchGrid}>
            {renderDuelSide(match, 'A', index)}
            <View pointerEvents="none" style={styles.vsBadge}>
              <View style={[styles.vsPill, { borderColor: alpha(ARENA_MAGENTA, 0.65) }]}>
                <Text style={[styles.vsText, { color: ARENA_MAGENTA }]}>VS</Text>
              </View>
              <View style={[styles.vsCount, { borderColor: colors.border, backgroundColor: alpha(colors.background, 0.9) }]}>
                <Text style={[styles.vsCountText, { color: colors.textMuted }]}>{total}</Text>
              </View>
            </View>
            {renderDuelSide(match, 'B', index)}
          </View>
          {winnerName ? (
            <View style={[styles.advanceStrip, { borderColor: alpha(ARENA_GREEN, 0.35), backgroundColor: alpha(ARENA_GREEN, 0.1) }]}>
              <Text style={[styles.advanceStripText, { color: ARENA_GREEN }]}>👑 {winnerName} advances</Text>
            </View>
          ) : null}
        </ArenaNeonFrame>
      </FadeInView>
    );
  };

  const creatorActions: { action: 'start' | 'finalizeQualifying' | 'finalize'; label: string; tint: string }[] = [];
  if (detail.isCreator && tournament.status === 'upcoming')
    creatorActions.push({ action: 'start', label: '▶ Start battle', tint: ARENA_MAGENTA });
  if (detail.isCreator && tournament.status === 'qualifying')
    creatorActions.push({ action: 'finalizeQualifying', label: '⚡ Close qualifying', tint: ARENA_CYAN });
  if (detail.isCreator && tournament.status === 'active')
    creatorActions.push({ action: 'finalize', label: '🏁 Finalize round', tint: ARENA_AMBER });

  const heroStats = [
    {
      icon: '⚔️',
      label: isQualifying ? `${tournament.size} candidates` : `${tournament.size} fighters`,
      color: ARENA_CYAN,
    },
    {
      icon: '🎯',
      label:
        tournament.mode === 'qualifying'
          ? `Top ${tournament.bracketSize || 16} advance`
          : `Round ${tournament.currentRound}/${tournament.totalRounds}`,
      color: ARENA_VIOLET,
    },
    { icon: '🗳️', label: `${detail.totalVotes.toLocaleString()} votes`, color: ARENA_MAGENTA },
  ];

  const heroTags = [
    { icon: '⚡', label: meta.label, color: meta.color },
    { icon: '⚔️', label: '1v1 Battles', color: '#f87171' },
    { icon: '🏆', label: 'Auto Rounds', color: '#facc15' },
    { icon: '🤝', label: 'Fan Vote', color: ARENA_GREEN },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <AmbientGlow
        tint={primaryAccent}
        tintAlt={auraTint(1 + Math.min(4, tournament.currentRound || 0))}
        intensity={0.8}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + spacing.xxl },
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={primaryAccent} />
        }
        showsVerticalScrollIndicator={false}
      >
        <FadeInView delay={0} offset={12} from="right" style={styles.heroWrap}>
          <ArenaNeonFrame accent={meta.color} secondary={ARENA_CYAN} style={styles.heroFrame}>
            <InkMarks tint={meta.color} hero foil />
            <View style={styles.heroContent}>
              <ArenaConsoleLabel label={`${meta.label} Tournament`} accent={meta.color} />
              <Text style={[styles.heroTitle, { color: colors.text }]}>{tournament.title}</Text>
              {tournament.creator?.username ? (
                <Text style={[styles.heroCreator, { color: colors.textDim }]}>
                  by @{tournament.creator.username}
                </Text>
              ) : null}
              <View style={styles.heroStatusRow}>
                <ArenaStatusPill
                  label={meta.label}
                  badge={meta.badge}
                  color={meta.color}
                  hot={tournament.status === 'active'}
                />
              </View>
              <ArenaStatPills items={heroStats} />
              <ArenaTags items={heroTags} />
              <TournamentArtwork tournament={tournament} style={styles.poster} />
              {tournament.description ? (
                <Text style={[styles.heroDescription, { color: colors.textMuted }]}>
                  {tournament.description}
                </Text>
              ) : null}
              {creatorActions.length ? (
                <View style={[styles.creatorPanel, { borderColor: alpha(ARENA_MAGENTA, 0.4), backgroundColor: alpha(ARENA_MAGENTA, 0.08) }]}>
                  <Text style={[styles.creatorPanelTitle, { color: ARENA_MAGENTA }]}>CREATOR CONTROLS</Text>
                  <View style={styles.creatorRow}>
                    {creatorActions.map((item) => (
                      <PressableScale
                        key={item.action}
                        scaleTo={0.97}
                        accessibilityLabel={item.label}
                        disabled={!!managing}
                        onPress={() => runCreatorAction(item.action)}
                        style={[styles.creatorBtn, { backgroundColor: item.tint }]}
                      >
                        {managing === item.action ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <View style={styles.stampSkew}>
                            <Text style={styles.creatorBtnText}>{item.label}</Text>
                          </View>
                        )}
                      </PressableScale>
                    ))}
                  </View>
                </View>
              ) : null}
              {voteError ? (
                <View style={[styles.errorStrip, { borderColor: alpha(colors.error, 0.4), backgroundColor: alpha(colors.error, 0.1) }]}>
                  <Text style={[styles.errorStripText, { color: colors.error }]}>{voteError}</Text>
                </View>
              ) : null}
            </View>
            <ArenaTicker items={DETAIL_TICKER} accent={meta.color} />
          </ArenaNeonFrame>
        </FadeInView>

        {champion ? (
          <FadeInView delay={70} offset={16} from="right" style={styles.championWrap}>
            <ArenaNeonFrame accent={ARENA_GREEN} secondary={ARENA_CYAN} style={styles.championFrame}>
              <InkMarks tint={ARENA_GREEN} hero foil />
              <View style={styles.championContent}>
                <ArenaConsoleLabel label="🏆 CHAMPION" accent={ARENA_GREEN} />
                <View style={[styles.championImageWrap, { borderColor: alpha(ARENA_GREEN, 0.65) }]}>
                  <SafeImage
                    uri={champion.charImage || champion.franchiseCover}
                    style={styles.championImage}
                    fallbackLabel={champion.charName}
                    resizeMode="cover"
                  />
                </View>
                <Text style={[styles.championName, { color: colors.text }]}>{champion.charName}</Text>
                <Text style={[styles.championSub, { color: colors.textMuted }]}>
                  The ultimate character of this bracket
                </Text>
              </View>
            </ArenaNeonFrame>
          </FadeInView>
        ) : null}

        {isQualifying ? (
          <View style={styles.section}>
            <FadeInView delay={90} offset={14}>
              <ArenaNeonFrame
                accent={ARENA_CYAN}
                secondary={ARENA_VIOLET}
                corners={false}
                style={styles.countdownFrame}
              >
                <InkMarks tint={ARENA_CYAN} foil />
                <View style={styles.countdownContent}>
                  {tournament.status === 'qualifying' ? (
                    <Countdown endsAt={tournament.qualifyingEndsAt} />
                  ) : (
                    <Text style={[styles.countdownValue, { color: ARENA_GREEN }]}>🏆 Qualifying has closed</Text>
                  )}
                  <View style={styles.countdownMetaRow}>
                    <AnimatedCount value={detail.totalVotes} color={ARENA_CYAN} style={styles.countdownMeta} />
                    <Text style={[styles.countdownMetaLabel, { color: colors.textDim }]}>votes cast · one vote per app</Text>
                  </View>
                </View>
              </ArenaNeonFrame>
            </FadeInView>

            <FadeInView delay={120} offset={12} style={styles.listHeading}>
              <View>
                <Text style={[styles.listTitle, { color: colors.text }]}>QUALIFYING RANKING</Text>
                <Text style={[styles.listSub, { color: colors.textMuted }]}>
                  {sortedParticipants.length} candidates · vote for your favorite
                </Text>
              </View>
              <View style={[styles.searchShell, { borderColor: colors.border, backgroundColor: alpha(colors.surface, 0.8) }]}>
                <TextInput
                  value={participantSearch}
                  onChangeText={setParticipantSearch}
                  placeholder="Search candidates…"
                  placeholderTextColor={colors.textDim}
                  style={[styles.searchInput, { color: colors.text }]}
                />
                <Text style={[styles.searchIcon, { color: ARENA_CYAN }]}>⌕</Text>
              </View>
              {filteredParticipants.length === 0 ? (
                <Text style={[styles.noResults, { color: colors.textDim }]}>
                  No candidates match “{participantSearch.trim()}”
                </Text>
              ) : (
                <View style={styles.participantGrid}>
                  {chunkPairs(filteredParticipants).map((row, rowIndex) => (
                    <View key={`row_${rowIndex}`} style={styles.participantRow}>
                      {row.map((item, index) => renderParticipant(item, rowIndex * 2 + index))}
                    </View>
                  ))}
                </View>
              )}
            </FadeInView>
          </View>
        ) : (
          <View style={styles.section}>
            <FadeInView delay={90} offset={14} style={styles.listHeading}>
              <View>
                <Text style={[styles.listTitle, { color: colors.text }]}>BRACKET · {shownRound?.label || `ROUND ${shownRoundNumber}`}</Text>
                <Text style={[styles.listSub, { color: colors.textMuted }]}>
                  {detail.totalVotes.toLocaleString()} votes cast
                  {isLiveRound && tournament.roundEndsAt ? ' · voting is live' : ''}
                </Text>
              </View>
            </FadeInView>

            {rounds.length ? (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.roundScroller}
                  contentContainerStyle={styles.roundTabs}
                >
                  {rounds.map((group, index) => {
                    const number = roundNumber(group, index);
                    const active = number === shownRoundNumber;
                    const live = tournament.status === 'active' && number === tournament.currentRound;
                    return (
                      <PressableScale
                        key={`${group.label}_${index}`}
                        scaleTo={0.97}
                        accessibilityLabel={`Show ${group.label}`}
                        onPress={() => setRoundChoice({ round: number, during: tournament.currentRound })}
                        style={[
                          styles.roundTab,
                          {
                            borderColor: active ? alpha(ARENA_MAGENTA, 0.65) : colors.border,
                            backgroundColor: active ? alpha(ARENA_MAGENTA, 0.12) : alpha(colors.surface, 0.72),
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.roundNumber,
                            { backgroundColor: alpha(active ? ARENA_MAGENTA : colors.textDim, 0.16) },
                          ]}
                        >
                          <Text
                            style={[
                              styles.roundNumberText,
                              { color: active ? ARENA_MAGENTA : colors.textDim },
                            ]}
                          >
                            {group.matches.length ? number : '🔒'}
                          </Text>
                        </View>
                        <View style={styles.roundCopy}>
                          <Text
                            style={[
                              styles.roundLabel,
                              { color: active ? ARENA_MAGENTA : colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {group.label}
                          </Text>
                          <Text style={[styles.roundCount, { color: colors.textDim }]}>
                            {group.matches.length ? `${group.matches.length} matches` : 'Upcoming'}
                          </Text>
                        </View>
                        {live ? <View style={[styles.liveDot, { backgroundColor: ARENA_MAGENTA }]} /> : null}
                      </PressableScale>
                    );
                  })}
                </ScrollView>

                {shownRound?.matches.length ? (
                  <View style={styles.matchList}>
                    {shownRound.matches.map(renderMatch)}
                  </View>
                ) : (
                  <ArenaNeonFrame accent={ARENA_VIOLET} secondary={ARENA_CYAN} corners={false} active={false} style={styles.emptyFrame}>
                    <InkMarks tint={ARENA_VIOLET} />
                    <View style={styles.emptyContent}>
                      <Text style={styles.emptyEmoji}>🔒</Text>
                      <Text style={[styles.emptyTitle, { color: colors.text }]}>
                        {shownRound?.label || 'This round'} is not open yet
                      </Text>
                      <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                        The winners of the previous round meet here. Vote in the current round to fill it.
                      </Text>
                    </View>
                  </ArenaNeonFrame>
                )}
              </>
            ) : (
              <ArenaNeonFrame accent={ARENA_VIOLET} secondary={ARENA_CYAN} corners={false} active={false} style={styles.emptyFrame}>
                <InkMarks tint={ARENA_VIOLET} />
                <View style={styles.emptyContent}>
                  <Text style={styles.emptyEmoji}>🏆</Text>
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>No matches yet</Text>
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    Bracket matchups appear here once qualifying closes.
                  </Text>
                </View>
              </ArenaNeonFrame>
            )}
          </View>
        )}

        <PressableScale
          scaleTo={0.98}
          accessibilityLabel="Back to all tournaments"
          onPress={() => navigation.goBack()}
          style={[styles.backLink, { borderColor: colors.border, backgroundColor: alpha(colors.surface, 0.75) }]}
        >
          <Text style={[styles.backLinkText, { color: colors.text }]}>← All Tournaments</Text>
        </PressableScale>
      </ScrollView>
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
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
  stampSkew: {
    transform: [{ skewX: '-8deg' }],
  },
  heroWrap: { marginBottom: spacing.md },
  heroFrame: {
    borderRadius: borderRadius.xl,
  },
  heroContent: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  heroTitle: {
    marginTop: spacing.sm,
    fontSize: 27,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: alpha(ARENA_VIOLET, 0.95),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  heroCreator: { marginTop: 4, fontSize: fontSize.xs },
  heroStatusRow: { marginTop: spacing.sm, alignItems: 'center' },
  heroDescription: {
    marginTop: spacing.md,
    fontSize: fontSize.sm,
    lineHeight: 20,
    textAlign: 'center',
  },
  poster: {
    width: 176,
    height: 232,
    marginTop: spacing.md,
    borderRadius: borderRadius.lg,
    shadowColor: ARENA_VIOLET,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 6,
  },
  artwork: {
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: alpha(colors.surface, 0.85),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  artworkScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(5, 5, 12, 0.62)',
  },
  artworkKicker: {
    position: 'absolute',
    top: spacing.sm,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  artworkGlyph: {
    fontSize: 38,
    textShadowColor: alpha(ARENA_MAGENTA, 0.95),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  artworkTitle: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
    color: colors.text,
  },
  artworkFoot: {
    position: 'absolute',
    bottom: spacing.sm,
    color: colors.textDim,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  creatorPanel: {
    width: '100%',
    marginTop: spacing.md,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  creatorPanelTitle: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  creatorRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
  creatorBtn: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: ARENA_MAGENTA,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  creatorBtnText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '900' },
  errorStrip: {
    width: '100%',
    marginTop: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  errorStripText: { fontSize: fontSize.xs, fontWeight: '700' },
  section: { marginTop: spacing.sm },
  countdownFrame: { borderRadius: borderRadius.lg },
  countdownContent: { padding: spacing.md, alignItems: 'center' },
  countdownValue: {
    fontSize: fontSize.lg,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  countdownMetaRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5, marginTop: 6 },
  countdownMeta: { fontSize: fontSize.sm, fontWeight: '900' },
  countdownMetaLabel: { fontSize: 12 },
  listHeading: { marginTop: spacing.lg, marginBottom: spacing.sm, gap: spacing.sm },
  listTitle: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  listSub: { fontSize: 12, marginTop: 3 },
  searchShell: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
  },
  searchInput: { flex: 1, fontSize: fontSize.sm },
  searchIcon: { fontSize: 22, fontWeight: '800' },
  noResults: { fontSize: fontSize.xs, textAlign: 'center', paddingVertical: spacing.lg },
  participantGrid: { gap: spacing.sm },
  participantRow: { flexDirection: 'row', gap: spacing.sm },
  participantWrap: { flex: 1, position: 'relative', marginTop: 9 },
  participantFrame: { borderRadius: borderRadius.lg },
  participantVisual: {
    height: 130,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: colors.surfaceLight,
  },
  participantBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.surfaceLight,
  },
  participantScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: alpha(colors.background, 0.58),
  },
  participantGlowBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 46,
    backgroundColor: alpha(colors.background, 0.75),
  },
  portraitFrame: {
    position: 'absolute',
    width: '42%',
    aspectRatio: 3 / 4,
    bottom: -8,
    alignSelf: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    shadowColor: ARENA_CYAN,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  portraitImage: { width: '100%', height: '100%' },
  participantBody: { paddingHorizontal: spacing.sm, paddingTop: 16, paddingBottom: spacing.sm },
  participantName: { fontSize: fontSize.sm, fontWeight: '900', minHeight: 34 },
  voteCountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 2, marginBottom: 6 },
  participantVotes: { fontSize: 21, fontWeight: '900' },
  voteCountLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  voteCta: {
    minHeight: 38,
    marginTop: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voteCtaText: { fontSize: fontSize.xs, fontWeight: '900' },
  voteCtaMuted: { opacity: 0.55 },
  rankBadge: {
    position: 'absolute',
    top: -8,
    left: '50%',
    marginLeft: -22,
    minWidth: 44,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    zIndex: 5,
    transform: [{ skewX: '-8deg' }],
  },
  rankText: {
    fontSize: 12,
    fontWeight: '900',
    textShadowColor: alpha(ARENA_MAGENTA, 0.65),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  votedRibbon: {
    position: 'absolute',
    top: 36,
    right: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    backgroundColor: alpha(ARENA_GREEN, 0.9),
    zIndex: 5,
  },
  votedRibbonText: { color: '#052e16', fontSize: 8, fontWeight: '900' },
  roundScroller: { flexGrow: 0, marginBottom: spacing.md },
  roundTabs: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md },
  roundTab: {
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  roundNumber: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundNumberText: { fontSize: 12, fontWeight: '900' },
  roundCopy: { flex: 1 },
  roundLabel: { fontSize: fontSize.xs, fontWeight: '900' },
  roundCount: { fontSize: 11, marginTop: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  matchList: { gap: spacing.md },
  matchFrame: { borderRadius: borderRadius.lg, padding: spacing.sm },
  matchMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  matchMeta: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  matchTotal: { fontSize: 12, fontWeight: '800' },
  matchGrid: { flexDirection: 'row', gap: spacing.xs },
  duelSideWrap: { flex: 1, minWidth: 0 },
  duelSide: { borderRadius: borderRadius.md, height: 290 },
  duelSideLoser: { opacity: 0.55 },
  duelVisual: { height: 146, position: 'relative', overflow: 'hidden', backgroundColor: colors.surfaceLight },
  duelBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.surfaceLight },
  duelScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: alpha(colors.background, 0.6) },
  duelPortraitFrame: {
    position: 'absolute',
    width: '56%',
    aspectRatio: 3 / 4,
    top: 12,
    alignSelf: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    shadowColor: ARENA_VIOLET,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 6,
  },
  duelPortrait: { width: '100%', height: '100%' },
  advancedBadge: {
    position: 'absolute',
    top: -8,
    left: '50%',
    marginLeft: -46,
    zIndex: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.full,
    backgroundColor: ARENA_GREEN,
  },
  advancedBadgeText: { color: '#052e16', fontSize: 8, fontWeight: '900' },
  duelBody: { paddingHorizontal: 9, paddingTop: 7, paddingBottom: spacing.sm },
  duelName: { fontSize: fontSize.xs, fontWeight: '900', minHeight: 30 },
  duelVotes: { fontSize: 18, fontWeight: '900' },
  duelSidePlaceholder: {
    flex: 1,
    minHeight: 250,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    gap: spacing.sm,
  },
  placeholderEmoji: { fontSize: 34 },
  vsBadge: {
    position: 'absolute',
    top: 112,
    left: '50%',
    marginLeft: -19,
    alignItems: 'center',
    gap: 4,
    zIndex: 6,
  },
  vsPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    backgroundColor: colors.background,
  },
  vsText: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  vsCount: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  vsCountText: { fontSize: 11, fontWeight: '800' },
  advanceStrip: {
    marginTop: spacing.sm,
    paddingVertical: 7,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  advanceStripText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  championWrap: { marginBottom: spacing.md },
  championFrame: { borderRadius: borderRadius.xl },
  championContent: { padding: spacing.lg, alignItems: 'center' },
  championImageWrap: {
    width: 138,
    height: 138,
    marginTop: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 2,
    overflow: 'hidden',
    shadowColor: ARENA_GREEN,
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 10,
  },
  championImage: { width: '100%', height: '100%' },
  championName: { marginTop: spacing.md, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  championSub: { marginTop: 4, fontSize: fontSize.xs, textAlign: 'center' },
  emptyFrame: { borderRadius: borderRadius.lg },
  emptyContent: { padding: spacing.lg, alignItems: 'center' },
  emptyEmoji: { fontSize: 38, opacity: 0.65 },
  emptyTitle: { marginTop: spacing.sm, fontSize: fontSize.md, fontWeight: '900', textAlign: 'center' },
  emptyText: { marginTop: 6, fontSize: fontSize.xs, lineHeight: 18, textAlign: 'center' },
  backLink: {
    marginTop: spacing.lg,
    minHeight: 44,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backLinkText: { fontSize: fontSize.xs, fontWeight: '900' },
}));
