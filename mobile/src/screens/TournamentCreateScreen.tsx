import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, fontSize, borderRadius, themed } from '../theme';
import { alpha, auraTint, ink, panel } from '../theme/cinematic';
import { useTheme } from '../hooks/useTheme';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import {
  ArenaConsoleLabel,
  ArenaNeonFrame,
  ArenaStatPills,
  ArenaTags,
  ArenaTicker,
  ArenaVoteBar,
  ARENA_AMBER,
  ARENA_CYAN,
  ARENA_GREEN,
  ARENA_MAGENTA,
  ARENA_VIOLET,
} from '../components/cinematic/Arena';
import FadeInView from '../components/FadeInView';
import PressableScale from '../components/PressableScale';
import SafeImage from '../components/SafeImage';
import { api, TournamentCharacterResult } from '../services/api';
import { clearScreenCache } from '../utils/screenCache';

type Mode = 'bracket' | 'qualifying';

const BRACKET_SIZES = [8, 16, 32];
const QUALIFYING_POOLS = [16, 32, 64];
const QUICK_SEARCHES = ['Frieren', 'Luffy', 'Naruto', 'Goku', 'Gojo', 'Sakura'];

const CREATE_TICKER = [
  { text: 'Pick your format', icon: '⚙️', color: ARENA_CYAN },
  { text: 'Draft fighters', icon: '🎴', color: ARENA_VIOLET },
  { text: 'Rally the fandom', icon: '🤝', color: ARENA_GREEN },
  { text: 'Crown a champion', icon: '👑', color: ARENA_MAGENTA },
  { text: 'Community vote', icon: '🗳️', color: '#fb923c' },
];

const CREATE_STATS = [
  { icon: '⚔️', label: '1V1 ELIMINATION', color: ARENA_MAGENTA },
  { icon: '🗳️', label: 'FAN POWERED', color: ARENA_CYAN },
  { icon: '⚡', label: 'LIVE FOR ALL', color: ARENA_AMBER },
];

const CREATE_TAGS = [
  { icon: '⚡', label: 'Bracket', color: ARENA_MAGENTA },
  { icon: '🎯', label: 'Qualifier', color: ARENA_CYAN },
  { icon: '🎴', label: 'Character draft', color: ARENA_VIOLET },
  { icon: '🏆', label: 'Champion', color: ARENA_GREEN },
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

function Chip({
  label,
  active,
  tint,
  onPress,
}: {
  label: string;
  active?: boolean;
  tint: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      scaleTo={0.95}
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: active ? tint : colors.border,
          backgroundColor: active ? alpha(tint, 0.18) : alpha(colors.surfaceLight, 0.75),
        },
      ]}
    >
      {active ? <InkMarks tint={tint} /> : null}
      <Text style={[styles.chipText, { color: active ? tint : colors.textMuted }]}>{label}</Text>
    </PressableScale>
  );
}

function ArenaSection({
  step,
  title,
  hint,
  children,
  tint = ARENA_CYAN,
}: {
  step: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
  tint?: string;
}) {
  return (
    <FadeInView style={styles.sectionWrap} offset={12} duration={420}>
      <ArenaNeonFrame accent={tint} secondary={ARENA_VIOLET} corners={false} style={styles.sectionFrame}>
        <InkMarks tint={tint} foil={step === '01'} />
        <View style={styles.sectionHeader}>
          <View style={[styles.stepBadge, { backgroundColor: alpha(tint, 0.18), borderColor: alpha(tint, 0.5) }]}>
            <Text style={[styles.stepText, { color: tint }]}>{step}</Text>
          </View>
          <View style={styles.sectionHeaderCopy}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
            {hint ? <Text style={[styles.sectionHint, { color: colors.textMuted }]}>{hint}</Text> : null}
          </View>
        </View>
        <View style={styles.sectionBody}>{children}</View>
      </ArenaNeonFrame>
    </FadeInView>
  );
}

export default function TournamentCreateScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors, isLaunch } = useTheme();
  const primaryAccent = isLaunch ? ARENA_CYAN : colors.primary;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<Mode>('bracket');
  const [size, setSize] = useState(16);
  const [bracketSize, setBracketSize] = useState(16);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TournamentCharacterResult[]>([]);
  const [selected, setSelected] = useState<TournamentCharacterResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const requestId = useRef(0);

  const poolSizes = mode === 'qualifying' ? QUALIFYING_POOLS : BRACKET_SIZES;
  const validSize = poolSizes.includes(size);
  const full = selected.length === size;
  const canSubmit =
    title.trim().length >= 3 && selected.length === size && validSize && !submitting;

  useEffect(() => {
    setSize(mode === 'qualifying' ? 16 : 16);
  }, [mode]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    const current = ++requestId.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await api.searchTournamentCharacters(q);
        if (current === requestId.current) setResults(found);
      } catch {
        if (current === requestId.current) setResults([]);
      } finally {
        if (current === requestId.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const toggleCharacter = useCallback(
    (character: TournamentCharacterResult) => {
      setSelected((prev) => {
        const exists = prev.some((item) => item.id === character.id);
        if (exists) return prev.filter((item) => item.id !== character.id);
        if (prev.length >= size) return prev;
        return [...prev, character];
      });
    },
    [size]
  );

  const submit = async () => {
    if (!canSubmit) return;
    if (!(await api.auth.isLoggedIn())) {
      Alert.alert('Sign in needed', 'Sign in to create a tournament that appears for everyone.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Sign in', onPress: () => navigation.navigate('Login') },
      ]);
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.tournaments.create({
        title: title.trim(),
        description: description.trim() || undefined,
        size,
        mode,
        bracketSize: mode === 'qualifying' ? bracketSize : size,
        participants: selected.map((item) => ({
          charId: item.id,
          charName: item.name,
          charImage: item.image,
        })),
      });
      clearScreenCache();
      Alert.alert('Tournament created', 'Your event is live for everyone in the arena.', [
        {
          text: 'Open it',
          onPress: () =>
            navigation.navigate('TournamentDetail', {
              id: String(created?.id || ''),
              title: title.trim(),
            }),
        },
      ]);
    } catch (error: any) {
      Alert.alert('Could not create', error?.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderResult = (item: TournamentCharacterResult) => {
    const chosen = selected.some((p) => p.id === item.id);
    return (
      <PressableScale
        key={item.id}
        scaleTo={0.98}
        accessibilityLabel={chosen ? `Remove ${item.name}` : `Add ${item.name}`}
        onPress={() => toggleCharacter(item)}
        style={[
          styles.resultRow,
          {
            backgroundColor: alpha(colors.surface, 0.8),
            borderColor: chosen ? alpha(ARENA_GREEN, 0.7) : colors.border,
          },
        ]}
      >
        <InkMarks tint={chosen ? ARENA_GREEN : primaryAccent} foil={chosen} />
        <SafeImage
          uri={item.image}
          style={styles.resultAvatar}
          fallbackLabel={item.name}
          resizeMode="cover"
        />
        <View style={styles.resultCopy}>
          <Text style={[styles.resultName, { color: chosen ? ARENA_GREEN : colors.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={[styles.resultMeta, { color: colors.textDim }]}>
            ♥ {(item.favourites || 0).toLocaleString()} favourites
          </Text>
        </View>
        <View
          style={[
            styles.resultAction,
            {
              backgroundColor: alpha(chosen ? ARENA_GREEN : primaryAccent, 0.16),
              borderColor: alpha(chosen ? ARENA_GREEN : primaryAccent, 0.5),
            },
          ]}
        >
          <Text style={[styles.resultActionText, { color: chosen ? ARENA_GREEN : primaryAccent }]}>
            {chosen ? '✓' : '+'}
          </Text>
        </View>
      </PressableScale>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <AmbientGlow tint={primaryAccent} tintAlt={auraTint(1)} intensity={0.75} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeInView style={styles.heroWrap} offset={10} from="right">
            <ArenaNeonFrame accent={ARENA_MAGENTA} secondary={ARENA_CYAN} style={styles.heroFrame}>
              <InkMarks tint={ARENA_MAGENTA} hero foil />
              <View style={styles.heroContent}>
                <ArenaConsoleLabel label="🏆 CREATE ARENA" accent={ARENA_CYAN} />
                <Text style={[styles.heroTitle, { color: colors.text }]}>Build Your Bracket</Text>
                <Text style={[styles.heroSubtitle, { color: colors.textMuted }]}>
                  Pick a format, draft your fighters, and let the fandom crown a champion.
                </Text>
                <ArenaStatPills items={CREATE_STATS} />
                <ArenaTags items={CREATE_TAGS} />
              </View>
              <ArenaTicker items={CREATE_TICKER} accent={ARENA_MAGENTA} />
            </ArenaNeonFrame>
          </FadeInView>

          <ArenaSection step="01" title="Event identity" hint="Name the battle your fans will remember." tint={ARENA_MAGENTA}>
            <Text style={[styles.label, { color: ARENA_MAGENTA }]}>TOURNAMENT NAME</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Best Isekai Hero 2026"
              placeholderTextColor={colors.textDim}
              style={[
                styles.input,
                {
                  backgroundColor: alpha(colors.background, 0.8),
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />
            <Text style={[styles.label, { color: ARENA_MAGENTA }]}>DESCRIPTION</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Tell everyone what this battle is about"
              placeholderTextColor={colors.textDim}
              multiline
              numberOfLines={3}
              style={[
                styles.input,
                styles.multiline,
                {
                  backgroundColor: alpha(colors.background, 0.8),
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />
          </ArenaSection>

          <ArenaSection step="02" title="Battle format" hint="Direct bracket or a community qualifying poll.">
            <Text style={[styles.label, { color: ARENA_CYAN }]}>MODE</Text>
            <View style={styles.modeGrid}>
              {[
                { key: 'bracket' as Mode, icon: '⚔️', title: 'Direct Bracket', sub: `${BRACKET_SIZES.join(' / ')} fighters`, tint: ARENA_MAGENTA },
                { key: 'qualifying' as Mode, icon: '⚡', title: 'Qualifying Poll', sub: `${QUALIFYING_POOLS.join(' / ')} candidates`, tint: ARENA_CYAN },
              ].map((item) => {
                const active = mode === item.key;
                return (
                  <PressableScale
                    key={item.key}
                    scaleTo={0.97}
                    accessibilityLabel={`${item.title} mode`}
                    onPress={() => setMode(item.key)}
                    style={[
                      styles.modeCard,
                      {
                        borderColor: active ? alpha(item.tint, 0.7) : colors.border,
                        backgroundColor: active ? alpha(item.tint, 0.12) : alpha(colors.background, 0.6),
                      },
                    ]}
                  >
                    <InkMarks tint={item.tint} foil={active} />
                    <Text style={styles.modeIcon}>{item.icon}</Text>
                    <Text style={[styles.modeTitle, { color: active ? item.tint : colors.text }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.modeSub, { color: colors.textDim }]}>{item.sub}</Text>
                  </PressableScale>
                );
              })}
            </View>

            <Text style={[styles.label, { color: ARENA_CYAN, marginTop: spacing.md }]}>
              {mode === 'qualifying' ? 'CHARACTER POOL' : 'BRACKET SIZE'}
            </Text>
            <View style={styles.chipRow}>
              {poolSizes.map((value) => (
                <Chip
                  key={value}
                  label={`${value}`}
                  active={size === value}
                  tint={mode === 'qualifying' ? ARENA_CYAN : ARENA_MAGENTA}
                  onPress={() => setSize(value)}
                />
              ))}
            </View>

            {mode === 'qualifying' ? (
              <>
                <Text style={[styles.label, { color: ARENA_MAGENTA, marginTop: spacing.md }]}>FINAL BRACKET</Text>
                <View style={styles.chipRow}>
                  {BRACKET_SIZES.map((value) => (
                    <Chip
                      key={value}
                      label={`${value}`}
                      active={bracketSize === value}
                      tint={ARENA_MAGENTA}
                      onPress={() => setBracketSize(value)}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </ArenaSection>

          <ArenaSection step="03" title="Draft fighters" hint="Search characters and pick the exact roster." tint={ARENA_VIOLET}>
            <View style={styles.progressHeader}>
              <Text style={[styles.progressLabel, { color: colors.text }]}>
                Selected {selected.length}/{size}
              </Text>
              <Text style={[styles.progressHint, { color: full ? ARENA_GREEN : colors.textDim }]}>
                {full ? 'ROSTER LOCKED' : `${size - selected.length} slots left`}
              </Text>
            </View>
            <ArenaVoteBar
              value={selected.length}
              max={Math.max(size, 1)}
              color={full ? ARENA_GREEN : ARENA_VIOLET}
            />

            {selected.length ? (
              <View style={styles.rosterGrid}>
                {selected.map((item) => (
                  <PressableScale
                    key={item.id}
                    scaleTo={0.95}
                    accessibilityLabel={`Remove ${item.name}`}
                    onPress={() => toggleCharacter(item)}
                    style={[
                      styles.rosterChip,
                      { borderColor: alpha(ARENA_VIOLET, 0.5), backgroundColor: alpha(colors.background, 0.75) },
                    ]}
                  >
                    <SafeImage
                      uri={item.image}
                      style={styles.rosterAvatar}
                      fallbackLabel={item.name}
                      resizeMode="cover"
                    />
                    <Text style={[styles.rosterName, { color: colors.text }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[styles.rosterRemove, { color: ARENA_MAGENTA }]}>×</Text>
                  </PressableScale>
                ))}
              </View>
            ) : (
              <Text style={[styles.hint, { color: colors.textDim }]}>Nothing selected yet.</Text>
            )}

            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search a character"
              placeholderTextColor={colors.textDim}
              style={[
                styles.input,
                {
                  backgroundColor: alpha(colors.background, 0.8),
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />
            <View style={styles.chipRow}>
              {QUICK_SEARCHES.map((term) => (
                <Chip key={term} label={term} tint={ARENA_CYAN} onPress={() => setQuery(term)} />
              ))}
            </View>

            {searching ? (
              <View style={styles.inlineLoader}>
                <ActivityIndicator color={ARENA_CYAN} />
                <Text style={[styles.inlineLoaderText, { color: colors.textMuted }]}>Searching characters…</Text>
              </View>
            ) : null}

            {!full && results.length ? (
              <View style={styles.resultsWrap}>{results.map(renderResult)}</View>
            ) : null}
            {!searching && !full && query.trim().length >= 2 && results.length === 0 ? (
              <Text style={[styles.hint, { color: colors.textDim }]}>No characters found.</Text>
            ) : null}
            {full && query.trim().length > 0 ? (
              <View style={[styles.fullBanner, { borderColor: alpha(ARENA_GREEN, 0.4), backgroundColor: alpha(ARENA_GREEN, 0.1) }]}>
                <InkMarks tint={ARENA_GREEN} foil />
                <Text style={[styles.fullBannerText, { color: ARENA_GREEN }]}>
                  🎉 Bracket full — remove a fighter to add another.
                </Text>
              </View>
            ) : null}
          </ArenaSection>

          <FadeInView style={styles.submitWrap} offset={10}>
            <PressableScale
              scaleTo={0.97}
              accessibilityLabel="Create tournament"
              disabled={!canSubmit}
              onPress={submit}
              style={[
                styles.submit,
                canSubmit
                  ? {
                      backgroundColor: primaryAccent,
                      borderColor: alpha(ARENA_CYAN, 0.8),
                      shadowColor: primaryAccent,
                      shadowOpacity: 0.45,
                      shadowRadius: 16,
                      elevation: 8,
                    }
                  : {
                      backgroundColor: alpha(colors.surfaceLight, 0.7),
                      borderColor: colors.border,
                    },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <View style={styles.stampSkew}>
                  <Text
                    style={[
                      styles.submitText,
                      { color: canSubmit ? '#0a0a0f' : colors.textDim },
                    ]}
                  >
                    {canSubmit
                      ? mode === 'qualifying'
                        ? `Create ${size} → ${bracketSize} Qualifier`
                        : `Create ${size}-Fighter Tournament`
                      : 'Select fighters to continue'}
                  </Text>
                </View>
              )}
            </PressableScale>
          </FadeInView>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = themed(() => ({
  container: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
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
  heroFrame: { borderRadius: borderRadius.xl },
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
  sectionWrap: { marginBottom: spacing.md },
  sectionFrame: { borderRadius: borderRadius.lg },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  stepBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ skewX: '-8deg' }],
  },
  stepText: {
    fontSize: 12,
    fontWeight: '900',
    textShadowColor: alpha(ARENA_MAGENTA, 0.6),
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  sectionHeaderCopy: { flex: 1 },
  sectionTitle: { fontSize: fontSize.md, fontWeight: '900' },
  sectionHint: { fontSize: 12, marginTop: 2 },
  sectionBody: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.md },
  label: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: spacing.sm,
  },
  hint: { fontSize: 12, lineHeight: 16, marginBottom: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 11,
    fontSize: fontSize.sm,
    marginBottom: spacing.md,
  },
  multiline: { minHeight: 78, textAlignVertical: 'top' },
  modeGrid: { flexDirection: 'row', gap: spacing.sm },
  modeCard: {
    position: 'relative',
    flex: 1,
    minHeight: 104,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  modeIcon: { fontSize: 22 },
  modeTitle: { marginTop: 6, fontSize: fontSize.xs, fontWeight: '900' },
  modeSub: { marginTop: 3, fontSize: 11, lineHeight: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    position: 'relative',
    minWidth: 42,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
  },
  chipText: { fontSize: fontSize.xs, fontWeight: '900' },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  progressLabel: { fontSize: fontSize.sm, fontWeight: '900' },
  progressHint: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  rosterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.md },
  rosterChip: {
    maxWidth: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  rosterAvatar: { width: 26, height: 30, borderRadius: 6 },
  rosterName: { maxWidth: 88, fontSize: 12, fontWeight: '800' },
  rosterRemove: { fontSize: 15, fontWeight: '900' },
  inlineLoader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  inlineLoaderText: { fontSize: fontSize.xs },
  resultsWrap: { gap: spacing.sm, marginTop: spacing.sm },
  resultRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  resultAvatar: { width: 42, height: 54, borderRadius: borderRadius.sm },
  resultCopy: { flex: 1 },
  resultName: { fontSize: fontSize.sm, fontWeight: '900' },
  resultMeta: { marginTop: 2, fontSize: 12 },
  resultAction: {
    width: 30,
    height: 30,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultActionText: { fontSize: 16, fontWeight: '900' },
  fullBanner: {
    position: 'relative',
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  fullBannerText: { fontSize: fontSize.xs, fontWeight: '900' },
  submitWrap: { marginTop: spacing.sm },
  submit: {
    minHeight: 54,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: fontSize.md, fontWeight: '900', letterSpacing: 0.3 },
}));
