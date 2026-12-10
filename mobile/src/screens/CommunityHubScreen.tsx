import React, { useCallback, useState } from 'react';
import { LIST_PERF } from '../utils/listPerf';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import FadeInView from '../components/FadeInView';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import ErrorView from '../components/ErrorView';
import { useTheme } from '../hooks/useTheme';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { colors, spacing, fontSize, borderRadius } from '../theme';
import { api } from '../services/api';
import type { ClubSummary } from '../types';
import { cleanText, formatCount } from '../utils/helpers';
import { maybePromptForReview } from '../services/reviewPrompt';

type CreateCategory = 'fan_club' | 'discussion' | 'watching' | 'reading' | 'other';

const CATEGORIES: { key: CreateCategory; label: string; emoji: string }[] = [
  { key: 'fan_club', label: 'Fan club', emoji: '💜' },
  { key: 'discussion', label: 'Discussion', emoji: '💬' },
  { key: 'watching', label: 'Watching', emoji: '🍿' },
  { key: 'reading', label: 'Reading', emoji: '📚' },
  { key: 'other', label: 'Other', emoji: '✳️' },
];

function categoryLabel(value?: string | null): string {
  const match = CATEGORIES.find((item) => item.key === value);
  return match ? `${match.emoji} ${match.label}` : '✳️ Community';
}

function clubGlyph(club: ClubSummary): string {
  const icon = (club.icon || '').trim();
  if (icon && !/^(https?:\/\/|data:|blob:|\/)/i.test(icon)) return icon.slice(0, 3);
  return (club.name || '?').trim().charAt(0).toUpperCase();
}

export default function CommunityHubScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors: theme } = useTheme();
  const { signedIn } = useSocialAuth();

  const [clubs, setClubs] = useState<ClubSummary[]>([]);
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CreateCategory>('fan_club');
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setError(null);

      const [allResult, mineResult] = await Promise.allSettled([
        api.clubs.list({ limit: 40 }),
        signedIn ? api.clubs.mine() : Promise.resolve({ clubs: [] }),
      ]);

      if (allResult.status === 'fulfilled') {
        setClubs(allResult.value?.clubs || []);
      } else {
        setError(
          allResult.reason instanceof Error ? allResult.reason.message : 'Could not load clubs.'
        );
      }

      if (mineResult.status === 'fulfilled') {
        setMemberIds(new Set((mineResult.value?.clubs || []).map((club) => club.id)));
      }

      setLoading(false);
      setRefreshing(false);
    },
    [signedIn]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const toggleJoin = useCallback(
    async (club: ClubSummary) => {
      if (!signedIn) {
        navigation.navigate('Login');
        return;
      }
      const wasMember = memberIds.has(club.id);
      setNotice(null);
      try {
        if (wasMember) await api.clubs.leave(club.id);
        else await api.clubs.join(club.id);
        setNotice(
          wasMember
            ? `You left ${club.name}.`
            : club.isPrivate
              ? `Join request sent to ${club.name}.`
              : `You joined ${club.name}!`
        );
        if (!wasMember) void maybePromptForReview('community');
        await load(true);
      } catch (e: unknown) {
        setNotice(e instanceof Error ? e.message : 'Could not update your membership.');
      }
    },
    [load, memberIds, navigation, signedIn]
  );

  const createClub = useCallback(async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNotice('Give your club a name with at least 2 characters.');
      return;
    }
    if (!signedIn) {
      navigation.navigate('Login');
      return;
    }
    setCreating(true);
    setNotice(null);
    try {
      const result = await api.clubs.create({
        name: trimmed,
        description: description.trim() || undefined,
        category,
      });
      setName('');
      setDescription('');
      setCategory('fan_club');
      setShowForm(false);
      setNotice(`${trimmed} is live for the community!`);
      await load(true);
      if (result?.club?.id) {
        navigation.navigate('ClubDetail', { id: result.club.id, title: result.club.name });
      }
    } catch (e: unknown) {
      setNotice(e instanceof Error ? e.message : 'Could not create the club.');
    } finally {
      setCreating(false);
    }
  }, [category, description, load, name, navigation, signedIn]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AmbientGlow tint={colors.primary} tintAlt="#22d3ee" intensity={0.7} />
      <ScreenHeader
        title="Communities"
        emoji="🏛️"
        subtitle="Every fandom has a home"
        right={
          <TouchableOpacity
            onPress={() => {
              if (!signedIn) {
                navigation.navigate('Login');
                return;
              }
              setShowForm((value) => !value);
            }}
            accessibilityLabel={showForm ? 'Close create club form' : 'Create a club'}
            style={[styles.headerBtn, { borderColor: theme.border }]}
          >
            <Text style={[styles.headerBtnText, { color: theme.text }]}>{showForm ? '✕' : '+'}</Text>
          </TouchableOpacity>
        }
      />

      <FadeInView delay={20}>
        <NeonSurface tint={colors.primary} active style={styles.hero}>
          <Text style={[styles.heroTitle, { color: theme.text }]}>Find your people</Text>
          <Text style={[styles.heroBody, { color: theme.textMuted }]}>
            Join public clubs, share theories and meet fans who watch the same shows. Clubs and
            member counts are shared with the whole community.
          </Text>
          <View style={styles.heroActions}>
            <TouchableOpacity
              onPress={() => navigation.navigate('Feed')}
              style={[styles.heroBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={styles.heroBtnText}>Share a hot take</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate('LocalChats')}
              style={[styles.heroBtn, { borderColor: theme.border }]}
            >
              <Text style={[styles.heroBtnOutline, { color: theme.text }]}>Open chats</Text>
            </TouchableOpacity>
          </View>
        </NeonSurface>
      </FadeInView>

      {!signedIn && (
        <TouchableOpacity
          onPress={() => navigation.navigate('Login')}
          style={[styles.signInBanner, { borderColor: theme.border }]}
        >
          <Text style={[styles.signInText, { color: theme.textMuted }]}>
            Browse freely. Sign in to join clubs and create your own.
          </Text>
          <Text style={[styles.signInAction, { color: theme.primary }]}>Sign in</Text>
        </TouchableOpacity>
      )}

      {showForm && (
        <NeonSurface tint={colors.primary} style={styles.form}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Club name"
            placeholderTextColor={theme.textDim}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="What is this club about?"
            placeholderTextColor={theme.textDim}
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            multiline
            maxLength={240}
          />
          <View style={styles.categoryRow}>
            {CATEGORIES.map((item) => {
              const active = item.key === category;
              return (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => setCategory(item.key)}
                  style={[
                    styles.categoryChip,
                    { borderColor: theme.border },
                    active && { backgroundColor: colors.primary, borderColor: colors.primary },
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      { color: active ? '#08090f' : theme.textMuted },
                    ]}
                  >
                    {item.emoji} {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            onPress={() => void createClub()}
            disabled={creating}
            style={[styles.createBtn, { backgroundColor: creating ? theme.surfaceLight : colors.primary }]}
          >
            <Text style={styles.createText}>{creating ? 'Creating…' : 'Create club'}</Text>
          </TouchableOpacity>
        </NeonSurface>
      )}

      {!!notice && <Text style={[styles.notice, { color: theme.primary }]}>{notice}</Text>}

      <FlatList {...LIST_PERF}
        data={clubs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />
        }
        renderItem={({ item, index }) => {
          const joined = memberIds.has(item.id);
          const members = item.memberCount ?? item._count?.members ?? 0;
          return (
            <FadeInView key={item.id} delay={Math.min(index, 8) * 40} offset={10}>
              <NeonSurface tint={colors.primary} style={styles.card}>
                <PressableScale
                  onPress={() => navigation.navigate('ClubDetail', { id: item.id, title: item.name })}
                  style={styles.cardPress}
                  accessibilityLabel={`Open ${item.name}`}
                >
                  <View style={[styles.cardEmoji, { backgroundColor: `${colors.primary}22` }]}>
                    <Text style={styles.cardEmojiText}>{clubGlyph(item)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>
                      {cleanText(item.name)}
                    </Text>
                    <Text style={[styles.cardTopic, { color: theme.primary }]}>
                      {categoryLabel(item.category)}
                      {item.isPrivate ? ' · 🔒 Private' : ''}
                    </Text>
                    <Text style={[styles.cardBody, { color: theme.textMuted }]} numberOfLines={2}>
                      {cleanText(item.description) || 'A place for fans to talk and share.'}
                    </Text>
                    <Text style={[styles.memberCount, { color: theme.textDim }]}>
                      👥 {formatCount(members)} members
                    </Text>
                  </View>
                </PressableScale>
                <TouchableOpacity
                  onPress={() => void toggleJoin(item)}
                  style={[
                    styles.joinBtn,
                    { borderColor: joined ? '#22c55e' : theme.border },
                    joined && { backgroundColor: '#22c55e22' },
                  ]}
                >
                  <Text style={[styles.join, { color: joined ? '#22c55e' : theme.text }]}>
                    {joined ? 'JOINED' : item.isPrivate ? 'REQUEST' : 'JOIN'}
                  </Text>
                </TouchableOpacity>
              </NeonSurface>
            </FadeInView>
          );
        }}
        ListHeaderComponent={
          error ? (
            <ErrorView message={error} onRetry={() => void load(true)} />
          ) : null
        }
        ListEmptyComponent={
          !loading && !error ? (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>🏛️</Text>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No clubs yet</Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                Create the first community and other fans can join it.
              </Text>
            </View>
          ) : loading ? (
            <ActivityIndicator color={colors.primary} style={styles.loading} />
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerBtnText: { fontSize: 20, fontWeight: '800', lineHeight: 22 },
  hero: { margin: spacing.md, padding: spacing.md },
  heroTitle: { fontSize: fontSize.md, fontWeight: '900' },
  heroBody: { fontSize: fontSize.xs, lineHeight: 18, marginTop: 6 },
  heroActions: { flexDirection: 'row', gap: 8, marginTop: spacing.sm },
  heroBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: borderRadius.full },
  heroBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  heroBtnOutline: { fontSize: 12, fontWeight: '800' },
  signInBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  signInText: { flex: 1, fontSize: fontSize.xs },
  signInAction: { fontSize: fontSize.xs, fontWeight: '900' },
  form: { marginHorizontal: spacing.md, marginBottom: spacing.sm, padding: spacing.sm },
  input: { borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 10, minHeight: 38, fontSize: fontSize.sm, marginBottom: 8 },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  categoryChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: borderRadius.full, borderWidth: 1 },
  categoryText: { fontSize: 11, fontWeight: '800' },
  createBtn: { paddingVertical: 9, borderRadius: borderRadius.full, alignItems: 'center' },
  createText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '900' },
  notice: { marginHorizontal: spacing.md, marginBottom: spacing.sm, fontSize: fontSize.xs, fontWeight: '800' },
  card: { marginBottom: spacing.sm, padding: spacing.sm },
  cardPress: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  cardEmoji: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardEmojiText: { fontSize: 20, fontWeight: '900' },
  cardTitle: { fontSize: fontSize.sm, fontWeight: '800' },
  cardTopic: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  cardBody: { fontSize: fontSize.xs, marginTop: 4 },
  memberCount: { fontSize: 11, marginTop: 4 },
  joinBtn: { alignSelf: 'flex-end', marginTop: spacing.sm, paddingHorizontal: 12, paddingVertical: 6, borderRadius: borderRadius.full, borderWidth: 1 },
  join: { fontSize: 11, fontWeight: '900' },
  empty: { alignItems: 'center', marginTop: spacing.xxl, paddingHorizontal: spacing.lg },
  emptyIcon: { fontSize: 38, marginBottom: spacing.sm },
  emptyTitle: { fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: fontSize.xs, textAlign: 'center', marginTop: 6 },
  loading: { marginTop: spacing.xl },
});
