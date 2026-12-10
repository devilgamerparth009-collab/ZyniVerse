import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import FadeInView from '../components/FadeInView';
import { useTheme } from '../hooks/useTheme';
import { colors, spacing, fontSize, borderRadius } from '../theme';
import { api, getCurrentUser } from '../services/api';
import { directMediaByMalId, directPublicAnimeList } from '../services/anilistDirect';
import { maybePromptForReview } from '../services/reviewPrompt';
import type { ListStatus } from '../types';

type ImportMode = 'anilist' | 'mal';
type ImportSummary = { imported: number; skipped: number; total: number };

const ANILIST_LIMIT = 50;
const MAL_LIMIT = 40;

const ANILIST_STATUS: Record<string, ListStatus> = {
  CURRENT: 'CURRENT',
  COMPLETED: 'COMPLETED',
  PLANNING: 'PLANNING',
  DROPPED: 'DROPPED',
  PAUSED: 'PAUSED',
  REPEATING: 'REWATCHING',
};

const MAL_STATUS: Record<string, ListStatus> = {
  watching: 'CURRENT',
  completed: 'COMPLETED',
  'plan to watch': 'PLANNING',
  dropped: 'DROPPED',
  'on-hold': 'PAUSED',
  paused: 'PAUSED',
  rewatching: 'REWATCHING',
};

function titleOf(media?: any): string | undefined {
  return (
    media?.title?.userPreferred ||
    media?.title?.english ||
    media?.title?.romaji ||
    media?.title?.native ||
    undefined
  );
}

function imageOf(media?: any): string | undefined {
  return media?.coverImage?.extraLarge || media?.coverImage?.large || media?.coverImage?.medium || undefined;
}

function toTenPointScore(score?: number | null): number | undefined {
  const value = Number(score) || 0;
  if (value <= 0) return undefined;
  return Math.max(1, Math.min(10, value > 10 ? Math.round(value / 10) : Math.round(value)));
}

async function writeEntry(input: {
  mediaId: number;
  status: ListStatus;
  type: string;
  title?: string;
  image?: string;
  progress?: number;
  total?: number;
  score?: number;
}): Promise<void> {
  const type = input.type === 'MANGA' ? 'MANGA' : 'ANIME';
  await api.watchlist.add({
    mediaId: input.mediaId,
    status: input.status,
    type,
    mediaTitle: input.title,
    mediaImage: input.image,
  });
  const progress = Math.max(0, Number(input.progress) || 0);
  const total = Math.max(0, Number(input.total) || 0);
  const score = toTenPointScore(input.score);
  if (progress || total || score) {
    await api.watchlist.edit({
      mediaId: input.mediaId,
      status: input.status,
      type,
      progress,
      total: total || undefined,
      score,
    });
  }
}

async function importAniList(username: string): Promise<ImportSummary> {
  const rows = await directPublicAnimeList(username, ANILIST_LIMIT);
  let imported = 0;
  let skipped = 0;
  for (const row of rows) {
    const media = row?.media;
    const mediaId = Number(media?.id);
    const status = ANILIST_STATUS[String(row?.status || '').toUpperCase()];
    if (!Number.isInteger(mediaId) || mediaId <= 0 || !status || media?.isAdult) {
      skipped += 1;
      continue;
    }
    try {
      await writeEntry({
        mediaId,
        status,
        type: media.type || 'ANIME',
        title: titleOf(media),
        image: imageOf(media),
        progress: row.progress,
        total: media.episodes,
        score: row.score,
      });
      imported += 1;
    } catch {
      skipped += 1;
    }
  }
  return { imported, skipped, total: rows.length };
}

type MalEntry = {
  malId: number;
  status: string;
  progress: number;
  total: number;
  score: number;
};

function parseMalXml(xml: string): MalEntry[] {
  if (!/<myanimelist/i.test(xml)) throw new Error('Paste a MyAnimeList XML export.');
  const blocks = xml.split('<anime>').slice(1);
  if (!blocks.length) throw new Error('No anime entries found in that XML.');

  return blocks.slice(0, MAL_LIMIT).map((block) => {
    const body = block.split('</anime>')[0];
    const extract = (tag: string) => {
      const match = body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return match ? match[1].trim() : '';
    };
    return {
      malId: Number(extract('series_animedb_id')) || 0,
      status: extract('status').toLowerCase(),
      progress: Number(extract('num_episodes_watched')) || 0,
      total: Number(extract('num_episodes')) || 0,
      score: Number(extract('my_score')) || 0,
    };
  });
}

async function importMal(xml: string): Promise<ImportSummary> {
  const entries = parseMalXml(xml);
  let imported = 0;
  let skipped = 0;
  for (const entry of entries) {
    const status = MAL_STATUS[entry.status];
    if (!entry.malId || !status) {
      skipped += 1;
      continue;
    }
    try {
      const media = await directMediaByMalId(entry.malId);
      const mediaId = Number(media?.id);
      if (!Number.isInteger(mediaId) || mediaId <= 0) {
        skipped += 1;
        continue;
      }
      await writeEntry({
        mediaId,
        status,
        type: media.type || 'ANIME',
        title: titleOf(media),
        image: imageOf(media),
        progress: entry.progress,
        total: entry.total || media.episodes,
        score: entry.score,
      });
      imported += 1;
    } catch {
      skipped += 1;
    }
  }
  return { imported, skipped, total: entries.length };
}

export default function ImportListScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors: theme } = useTheme();

  const [mode, setMode] = useState<ImportMode>('anilist');
  const [username, setUsername] = useState('');
  const [xml, setXml] = useState('');
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((user) => {
        if (active) setLoggedIn(!!user);
      })
      .catch(() => {
        if (active) setLoggedIn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runImport = async () => {
    if (!loggedIn) {
      navigation.navigate('Login');
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const result = mode === 'anilist' ? await importAniList(username) : await importMal(xml);
      setSummary(result);
      if (result.imported > 0) await maybePromptForReview('import');
    } catch (e: any) {
      setError(e?.message || 'Could not import that list');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AmbientGlow tint={theme.primary} tintAlt="#a855f7" intensity={0.7} />
      <ScreenHeader
        title="Import List"
        emoji="📥"
        subtitle="Bring your anime history into ZyniVerse"
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + spacing.xxl },
        ]}
      >
        {loggedIn === false && (
          <TouchableOpacity
            style={styles.signInBanner}
            onPress={() => navigation.navigate('Login')}
          >
            <Text style={styles.signInText}>Sign in to import →</Text>
          </TouchableOpacity>
        )}

        <View style={styles.modeRow}>
          {([
            { key: 'anilist' as const, label: 'AniList', icon: '🌸' },
            { key: 'mal' as const, label: 'MyAnimeList', icon: '📄' },
          ]).map((option) => (
            <NeonSurface
              key={option.key}
              tint={theme.primary}
              active={mode === option.key}
              style={[
                styles.modeChip,
                mode === option.key && styles.modeChipActive,
                { borderColor: mode === option.key ? theme.primary : theme.border },
              ]}
            >
            <TouchableOpacity
              onPress={() => {
                setMode(option.key);
                setSummary(null);
                setError(null);
              }}
            >
              <Text style={[styles.modeLabel, { color: mode === option.key ? theme.primary : theme.text }]}>
                {option.icon} {option.label}
              </Text>
            </TouchableOpacity>
            </NeonSurface>
          ))}
        </View>

        <NeonSurface tint={theme.primary} active style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {mode === 'anilist' ? (
            <>
              <Text style={[styles.label, { color: theme.text }]}>Public AniList username</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder="Your username"
                placeholderTextColor={theme.textDim}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              />
              <Text style={[styles.hint, { color: theme.textDim }]}>
                Public lists only · first {ANILIST_LIMIT} recently updated anime.
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: theme.text }]}>MyAnimeList XML export</Text>
              <TextInput
                value={xml}
                onChangeText={setXml}
                placeholder="Paste the contents of your MAL XML export"
                placeholderTextColor={theme.textDim}
                multiline
                style={[styles.input, styles.xmlInput, { color: theme.text, borderColor: theme.border }]}
              />
              <Text style={[styles.hint, { color: theme.textDim }]}>
                Entries are matched by MAL ID · first {MAL_LIMIT} anime.
              </Text>
            </>
          )}
        </NeonSurface>

        <TouchableOpacity
          style={[styles.importButton, { backgroundColor: theme.primary, opacity: busy || loggedIn === false ? 0.55 : 1 }]}
          onPress={() => void runImport()}
          disabled={busy || loggedIn === false}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.importButtonText}>Import my list</Text>
          )}
        </TouchableOpacity>

        {error && <Text style={[styles.error, { color: theme.error }]}>{error}</Text>}

        {summary && (
          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.summaryTitle, { color: theme.text }]}>Import finished</Text>
            <Text style={[styles.summaryText, { color: theme.textMuted }]}>
              {summary.imported} added · {summary.skipped} skipped of {summary.total} entries checked.
            </Text>
          </View>
        )}

        <Text style={[styles.footer, { color: theme.textDim }]}>
          Imported entries are saved to the ZyniVerse account you are signed into. Private lists are
          not visible to the app.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.md },
  signInBanner: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: `${colors.primary}66`,
    backgroundColor: `${colors.primary}18`,
    marginBottom: spacing.md,
  },
  signInText: { color: colors.primary, fontWeight: '800', fontSize: fontSize.sm },
  modeRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  modeChip: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeChipActive: { backgroundColor: `${colors.primary}1f` },
  modeLabel: { fontSize: fontSize.sm, fontWeight: '800' },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  label: { fontSize: fontSize.md, fontWeight: '800', marginBottom: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.sm,
  },
  xmlInput: { minHeight: 150, textAlignVertical: 'top' },
  hint: { fontSize: fontSize.xs, marginTop: spacing.sm, lineHeight: 16 },
  importButton: {
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  importButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: fontSize.md },
  error: { fontSize: fontSize.sm, marginTop: spacing.md, textAlign: 'center' },
  summaryTitle: { fontSize: fontSize.md, fontWeight: '800' },
  summaryText: { fontSize: fontSize.sm, marginTop: 4 },
  footer: { fontSize: fontSize.xs, textAlign: 'center', marginTop: spacing.lg, lineHeight: 17 },
});
