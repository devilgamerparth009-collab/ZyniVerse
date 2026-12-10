import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Easing,
  Alert,
  Linking,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { api, getCurrentUser } from '../services/api';
import { User, WatchParty, WatchPartyMessage, WatchPartySyncState } from '../types';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import GlassPanel from '../components/cinematic/GlassPanel';
import SectionHeading from '../components/cinematic/SectionHeading';
import FadeInView from '../components/FadeInView';
import SafeImage from '../components/SafeImage';
import { SkeletonBlock } from '../components/Skeletons';
import { spacing, borderRadius } from '../theme';
import { alpha, editorial, neon, panel, radius, space } from '../theme/cinematic';
import { timeAgo } from '../utils/helpers';

const REACTIONS = ['❤️', '🔥', '😂', '👏', '😮', '🎉'];
const SYNC_INTERVAL_MS = 10_000;
const MEMBER_REFRESH_EVERY = 3;

function Avatar({ uri, name, size = 30 }: { uri?: string | null; name?: string | null; size?: number }) {
  const label = name || 'Fan';
  return (
    <SafeImage
      uri={uri}
      fallbackLabel={label}
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#1a1a2e',
      }}
    />
  );
}

function clock(seconds?: number | null): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

function statusMeta(status?: string) {
  if (status === 'live') return { label: 'LIVE', color: neon.rose };
  if (status === 'ended') return { label: 'ENDED', color: '#64748b' };
  return { label: 'WAITING', color: neon.amber };
}

function youtubeId(rawUrl: string): string | null {
  const match = rawUrl.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{6,})/
  );
  return match?.[1] || null;
}

function safeVideoUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    /* invalid URL — rendered as a safe error panel below */
  }
  return null;
}

/**
 * Player markup. Only a validated https/http source is injected; YouTube uses
 * an extracted video id. A WebView message bridge applies host sync changes
 * without reloading the iframe every poll.
 */
function buildVideoHtml(rawUrl: string, autoplay: boolean): string {
  const yt = youtubeId(rawUrl);
  const auto = autoplay ? 'true' : 'false';

  if (yt) {
    const src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(yt) + '?autoplay=' + (autoplay ? '1' : '0') + '&playsinline=1&rel=0&modestbranding=1&controls=1';
    return `<!doctype html><html><head>
      <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
      <style>html,body,iframe{margin:0;width:100%;height:100%;background:#000;border:0;overflow:hidden}</style>
    </head><body>
      <iframe src="${src}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </body></html>`;
  }

  const safe = safeVideoUrl(rawUrl);
  if (!safe) {
    return `<!doctype html><html><body style="margin:0;background:#05060d;color:#e8eaf6;font-family:system-ui;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center">
      <div><p style="margin:0 0 8px;font-weight:700">This video link can't be played.</p><p style="margin:0;font-size:13;opacity:.8">Use a direct https video link (mp4/m3u8), a YouTube link, or pick a local video on your device.</p></div></body></html>`;
  }

  const isDirectFile = /\.(mp4|webm|ogg|m3u8)(\?|#|$)/i.test(safe) || safe.startsWith('file://') || safe.startsWith('content://') || safe.startsWith('blob:');

  const src = JSON.stringify(safe);
  return `<!doctype html><html><head>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain}</style>
    <script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.13/dist/hls.min.js"></script>
  </head><body>
    <video id="v" controls playsinline ${autoplay ? 'autoplay' : ''}></video>
    <script>
      var src = ${src};
      var playing = ${auto};
      var video = document.getElementById('v');
      function applySync(nextPlaying, pos) {
        playing = !!nextPlaying;
        var target = Math.max(0, Number(pos) || 0);
        if (Math.abs(video.currentTime - target) > 1.5) video.currentTime = target;
        if (playing) video.play().catch(function () {}); else video.pause();
      }
      window.addEventListener('message', function (event) {
        try {
          var data = JSON.parse(event.data);
          if (data && data.type === 'party-sync') applySync(data.isPlaying, data.playbackPos);
        } catch (err) {}
      });
      if (src.indexOf('.m3u8') !== -1 && window.Hls && window.Hls.isSupported()) {
        var hls = new window.Hls();
        hls.loadSource(src);
        hls.attachMedia(video);
      } else {
        video.src = src;
      }
      if (playing) video.play().catch(function () {});
    </script>
  </body></html>`;
}

/* Local floating emoji — reactions are a vibe burst, not stored state. */
function FloatingEmoji({
  id,
  emoji,
  x,
  onDone,
}: {
  id: number;
  emoji: string;
  x: number;
  onDone: (id: number) => void;
}) {
  const t = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      t.setValue(1);
      onDone(id);
      return;
    }
    Animated.timing(t, {
      toValue: 1,
      duration: 1500,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
      isInteraction: false,
    }).start(() => onDone(id));
  }, [id, onDone, reducedMotion, t]);

  return (
    <Animated.Text
      style={{
        position: 'absolute',
        bottom: 0,
        left: x,
        fontSize: 28,
        opacity: t.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -180] }) },
          { scale: t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.6, 1.15, 0.9] }) },
        ],
      }}
    >
      {emoji}
    </Animated.Text>
  );
}

export default function WatchPartyRoomScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const partyId: string = route?.params?.id;
  const { colors, isLaunch, isChristmas } = useTheme();
  const tint = isLaunch ? neon.cyan : isChristmas ? '#7dd3fc' : colors.primary || neon.violet;

  const [party, setParty] = useState<WatchParty | null>(null);
  const [sync, setSync] = useState<WatchPartySyncState | null>(null);
  const [messages, setMessages] = useState<WatchPartyMessage[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoDraft, setVideoDraft] = useState('');
  const [videoEditor, setVideoEditor] = useState(false);
  const [floaters, setFloaters] = useState<{ id: number; emoji: string; x: number }[]>([]);

  const scrollRef = useRef<ScrollView>(null);
  const webViewRef = useRef<WebView>(null);
  const userRef = useRef<User | null>(null);
  const syncRef = useRef<WatchPartySyncState | null>(null);
  const joinedRef = useRef(false);
  const isHostRef = useRef(false);
  const mountedRef = useRef(true);
  const floaterId = useRef(0);
  const pollCount = useRef(0);

  const isHost = !!user && !!party && user.id === party.hostId;
  const status = statusMeta(party?.status);
  const cover = party?.coverImage || party?.mediaImage;

  const applyParty = useCallback((data: WatchParty) => {
    const next: WatchPartySyncState = {
      isPlaying: data.isPlaying,
      playbackPos: data.playbackPos,
      episode: data.episode,
      status: data.status,
      lastSyncAt: data.lastSyncAt,
    };
    syncRef.current = next;
    setSync(next);
    setParty(data);
    isHostRef.current = !!userRef.current && data.hostId === userRef.current.id;
  }, []);

  const applySync = useCallback((next: WatchPartySyncState) => {
    syncRef.current = next;
    setSync(next);
    setParty((prev) =>
      prev
        ? {
            ...prev,
            episode: next.episode,
            status: next.status,
            isPlaying: next.isPlaying,
            playbackPos: next.playbackPos,
            lastSyncAt: next.lastSyncAt,
          }
        : prev
    );
  }, []);

  const pushSync = useCallback((state: WatchPartySyncState | null) => {
    const payload = JSON.stringify({
      type: 'party-sync',
      isPlaying: !!state?.isPlaying,
      playbackPos: state?.playbackPos || 0,
    });
    webViewRef.current?.injectJavaScript(`window.postMessage(${JSON.stringify(payload)}, '*');`);
  }, []);

  useEffect(() => {
    if (videoOpen) pushSync(sync);
  }, [pushSync, sync, videoOpen]);

  const loadParty = useCallback(async () => {
    try {
      const data = await api.watchParty.get(partyId);
      if (!mountedRef.current) return;
      applyParty(data);
      setError(null);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(e?.message || 'Could not load this room');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [applyParty, partyId]);

  const loadMessages = useCallback(async () => {
    try {
      const rows = await api.watchParty.messages(partyId);
      if (mountedRef.current) setMessages(rows);
    } catch {
      // Chat is best-effort; a failed poll must not blank the room.
    }
  }, [partyId]);

  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      try {
        const current = await getCurrentUser().catch(() => null);
        if (!mountedRef.current) return;
        userRef.current = current;
        setUser(current);

        // Load first, then decide whether this viewer needs a membership row.
        // The host must never be removed from their own room on unmount.
        const data = await api.watchParty.get(partyId);
        if (!mountedRef.current) return;
        applyParty(data);
        isHostRef.current = !!current && data.hostId === current.id;
        joinedRef.current = !!current && !isHostRef.current;
        if (joinedRef.current) {
          try {
            await api.watchParty.join(partyId);
          } catch {
            /* A failed join still lets the viewer read and chat. */
          }
        }
        await loadMessages();
      } catch (e: any) {
        if (mountedRef.current) setError(e?.message || 'Could not load this room');
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    })();

    const syncTimer = setInterval(() => {
      api.watchParty
        .sync(partyId)
        .then((next) => {
          if (!mountedRef.current) return;
          applySync(next);
          pollCount.current += 1;
          if (pollCount.current % MEMBER_REFRESH_EVERY === 0) void loadParty();
        })
        .catch(() => {});
    }, SYNC_INTERVAL_MS);

    const chatTimer = setInterval(() => {
      void loadMessages();
    }, 6000);

    return () => {
      mountedRef.current = false;
      clearInterval(syncTimer);
      clearInterval(chatTimer);
      if (joinedRef.current && !isHostRef.current) {
        api.watchParty.leave(partyId).catch(() => {});
      }
    };
  }, [applyParty, applySync, loadMessages, loadParty, partyId]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadParty(), loadMessages()]);
    setLoading(false);
  }, [loadParty, loadMessages]);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<WatchParty | null>): Promise<boolean> => {
      setBusy(key);
      setActionError(null);
      try {
        const updated = await fn();
        if (updated) applyParty(updated);
        return true;
      } catch (e: any) {
        setActionError(e?.message || 'Action failed');
        return false;
      } finally {
        setBusy(null);
      }
    },
    [applyParty]
  );

  const startParty = () => runAction('start', () => api.watchParty.update(partyId, { action: 'start' }));
  const endParty = () => runAction('end', () => api.watchParty.update(partyId, { action: 'end' }));

  const stepEpisode = (delta: number) => {
    const next = Math.max(1, (party?.episode || 1) + delta);
    if (next === party?.episode) return;
    void runAction('episode', () => api.watchParty.update(partyId, { episode: next }));
  };

  const togglePlayback = () =>
    void runAction('playback', () =>
      api.watchParty.update(partyId, {
        isPlaying: !(sync?.isPlaying ?? false),
        playbackPos: sync?.playbackPos || 0,
      })
    );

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
        setVideoDraft(result.assets[0].uri);
      }
    } catch (e: any) {
      Alert.alert('Could not pick video', e?.message || 'Please try again.');
    }
  };

  const saveVideo = async () => {
    const url = videoDraft.trim();
    if (!url) return;
    const ok = await runAction('video', () =>
      api.watchParty.update(partyId, { videoUrl: url, videoType: 'external' })
    );
    if (!ok) return;
    setVideoEditor(false);
    setVideoDraft('');
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft('');
    try {
      await api.watchParty.send(partyId, text);
      await loadMessages();
      scrollRef.current?.scrollToEnd({ animated: true });
    } catch (e: any) {
      setActionError(e?.message || 'Message not sent');
      setDraft(text);
    } finally {
      setSending(false);
    }
  };

  const react = useCallback((emoji: string) => {
    const id = floaterId.current++;
    setFloaters((prev) => [...prev, { id, emoji, x: 20 + (id * 37) % 220 }]);
  }, []);

  const removeFloater = useCallback((id: number) => {
    setFloaters((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const leave = async () => {
    try {
      if (joinedRef.current && !isHostRef.current) await api.watchParty.leave(partyId);
    } catch {
      /* Leaving the view should still work if the network drops. */
    }
    joinedRef.current = false;
    navigation.goBack();
  };

  const memberCount = party?.members?.length || 0;
  const headerSub = useMemo(() => {
    if (!party) return 'Joining the room…';
    return `${status.label} · Episode ${party.episode} · ${memberCount} watching`;
  }, [memberCount, party, status.label]);

  if (loading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Watch Party" subtitle="Joining the room…" emoji="◉" accent={tint} />
        <View style={styles.roomSkeleton}>
          <SkeletonBlock height={204} radius={borderRadius.lg} />
          <View style={styles.skeletonStats}>
            {[0, 1, 2, 3].map((item) => (
              <SkeletonBlock key={item} height={54} radius={borderRadius.md} style={styles.skeletonStat} />
            ))}
          </View>
          <SkeletonBlock height={140} radius={borderRadius.lg} style={styles.skeletonBlock} />
          <SkeletonBlock height={200} radius={borderRadius.lg} style={styles.skeletonBlock} />
        </View>
      </View>
    );
  }

  if (error || !party) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        <ScreenHeader title="Watch Party" subtitle="Room unavailable" emoji="◉" accent={tint} />
        <View style={styles.center}>
          <Text style={styles.centerIcon}>🚫</Text>
          <Text style={[styles.centerTitle, { color: colors.text }]}>Room not found</Text>
          <Text style={[styles.centerText, { color: colors.textMuted }]}>{error}</Text>
          <PressableScale
            scaleTo={0.95}
            style={[styles.primaryBtn, { backgroundColor: tint }]}
            onPress={() => void refreshAll()}
          >
            <Text style={styles.primaryBtnText}>Retry</Text>
          </PressableScale>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={tint} tintAlt={neon.violet} intensity={0.7} />
      <ScreenHeader title={party.mediaTitle} subtitle={headerSub} emoji="◉" accent={tint} />

      {!!actionError && (
        <View style={[styles.errorStrip, { borderColor: alpha(neon.rose, 0.5) }]}>
          <Text style={[styles.errorStripText, { color: colors.text }]}>{actionError}</Text>
          <TouchableOpacity hitSlop={8} onPress={() => setActionError(null)}>
            <Text style={{ color: colors.textDim, fontSize: 15 }}>✕</Text>
          </TouchableOpacity>
        </View>
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 18 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero panel */}
          <FadeInView delay={20}>
            <View style={styles.heroWrap}>
              <GlassPanel tint={status.color} active depth={2} style={styles.hero}>
                <SafeImage
                  uri={cover}
                  fallbackLabel={party.mediaTitle}
                  style={styles.heroImage}
                  accessibilityLabel={party.mediaTitle}
                />
                <View style={styles.heroScrim} />
                <View style={styles.heroTop}>
                  <View style={[styles.statusPill, { backgroundColor: status.color }]}>
                    {party.status === 'live' && <View style={styles.liveDot} />}
                    <Text style={styles.statusText}>{status.label}</Text>
                  </View>
                  <View style={styles.episodePill}>
                    <Text style={styles.episodePillText}>EP {party.episode}</Text>
                  </View>
                </View>
                <View style={styles.heroBottom}>
                  <Text style={styles.heroTitle} numberOfLines={2}>
                    {party.mediaTitle}
                  </Text>
                  <View style={styles.hostRow}>
                    <Avatar uri={party.host?.avatar} name={party.host?.username} size={26} />
                    <Text style={styles.hostName} numberOfLines={1}>
                      Hosted by {party.host?.username || 'a fan'}
                    </Text>
                    <Text style={styles.hostDot}>•</Text>
                    <Text style={styles.hostName}>{timeAgo(party.createdAt)}</Text>
                  </View>
                </View>
              </GlassPanel>
            </View>
          </FadeInView>

          {/* Sync strip */}
          <FadeInView delay={60}>
            <View style={styles.syncStrip}>
              {[
                {
                  label: 'PLAYBACK',
                  value: sync?.isPlaying ? 'PLAYING' : 'PAUSED',
                  color: sync?.isPlaying ? neon.green : neon.amber,
                },
                { label: 'POSITION', value: clock(sync?.playbackPos), color: colors.text },
                { label: 'EPISODE', value: `#${sync?.episode ?? party.episode}`, color: tint },
                {
                  label: 'SYNCED',
                  value: sync?.lastSyncAt ? timeAgo(sync.lastSyncAt) : '—',
                  color: colors.textMuted,
                },
              ].map((stat) => (
                <GlassPanel key={stat.label} tint={stat.color} style={styles.syncCell}>
                  <Text style={[styles.syncLabel, { color: colors.textDim }]}>{stat.label}</Text>
                  <Text style={[styles.syncValue, { color: stat.color }]} numberOfLines={1}>
                    {stat.value}
                  </Text>
                </GlassPanel>
              ))}
            </View>
          </FadeInView>

          {/* Members */}
          <FadeInView delay={90}>
            <View style={styles.section}>
              <SectionHeading
                eyebrow="IN THE ROOM"
                title="Who's watching"
                subtitle={`${memberCount} ${memberCount === 1 ? 'fan' : 'fans'} connected`}
                tint={tint}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.memberScroll}>
                {(party.members || []).map((m) => (
                  <View key={m.id} style={styles.memberCard}>
                    <View style={[styles.memberRing, { borderColor: m.role === 'host' ? tint : colors.border }]}>
                      <Avatar uri={m.user?.avatar} name={m.user?.username} size={40} />
                    </View>
                    <Text style={[styles.memberName, { color: colors.textMuted }]} numberOfLines={1}>
                      {m.user?.username || 'Fan'}
                    </Text>
                    {m.role === 'host' && <Text style={[styles.memberBadge, { color: tint }]}>HOST</Text>}
                  </View>
                ))}
                {memberCount === 0 && (
                  <Text style={[styles.memberName, { color: colors.textDim }]}>
                    Nobody here yet — invite a friend.
                  </Text>
                )}
              </ScrollView>
            </View>
          </FadeInView>

          {/* Video source */}
          <FadeInView delay={120}>
            <GlassPanel tint={tint} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Watch together</Text>
                {!!party.videoUrl && (
                  <View style={[styles.tagPill, { borderColor: alpha(tint, 0.45), backgroundColor: alpha(tint, 0.12) }]}>
                    <Text style={[styles.tagText, { color: tint }]}>{party.videoType || 'video'}</Text>
                  </View>
                )}
              </View>

              {party.videoUrl ? (
                <>
                  <Text style={[styles.cardBody, { color: colors.textMuted }]} numberOfLines={1}>
                    {party.videoUrl}
                  </Text>
                  <View style={styles.rowGap}>
                    <PressableScale
                      scaleTo={0.96}
                      style={[styles.primaryBtn, { backgroundColor: tint, flex: 1 }]}
                      onPress={() => setVideoOpen(true)}
                    >
                      <Text style={styles.primaryBtnText}>▶ Open player</Text>
                    </PressableScale>
                    {isHost && (
                      <PressableScale
                        scaleTo={0.95}
                        style={[styles.ghostBtn, { borderColor: colors.border }]}
                        onPress={() => {
                          setVideoDraft(party.videoUrl || '');
                          setVideoEditor(true);
                        }}
                      >
                        <Text style={[styles.ghostBtnText, { color: colors.textMuted }]}>Change</Text>
                      </PressableScale>
                    )}
                  </View>
                </>
              ) : (
                <>
                  <Text style={[styles.cardBody, { color: colors.textMuted }]}>
                    {isHost
                      ? 'Add a direct MP4, HLS or YouTube link. Everyone in the room opens the same player.'
                      : 'The host has not added a video source yet. Chat is open — hang tight.'}
                  </Text>
                  {isHost && (
                    <PressableScale
                      scaleTo={0.95}
                      style={[styles.primaryBtn, { backgroundColor: tint, marginTop: 12, alignSelf: 'flex-start' }]}
                      onPress={() => {
                        setVideoDraft('');
                        setVideoEditor(true);
                      }}
                    >
                      <Text style={styles.primaryBtnText}>＋ Add video source</Text>
                    </PressableScale>
                  )}
                </>
              )}
            </GlassPanel>
          </FadeInView>

          {/* Host controls */}
          {isHost && (
            <FadeInView delay={150}>
              <GlassPanel tint={tint} active style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Host controls</Text>
                  <View style={[styles.tagPill, { borderColor: alpha(tint, 0.45), backgroundColor: alpha(tint, 0.12) }]}>
                    <Text style={[styles.tagText, { color: tint }]}>HOST</Text>
                  </View>
                </View>

                <View style={styles.rowGap}>
                  <PressableScale
                    scaleTo={0.96}
                    disabled={party.status === 'live' || busy === 'start'}
                    onPress={() => void startParty()}
                    style={[
                      styles.primaryBtn,
                      {
                        flex: 1,
                        backgroundColor: party.status === 'live' ? colors.surfaceLight : neon.green,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: party.status === 'live' ? colors.textDim : '#052e16' },
                      ]}
                    >
                      {busy === 'start' ? 'Starting…' : '▶ Start party'}
                    </Text>
                  </PressableScale>
                  <PressableScale
                    scaleTo={0.96}
                    disabled={party.status === 'ended' || busy === 'end'}
                    onPress={() => void endParty()}
                    style={[
                      styles.primaryBtn,
                      {
                        flex: 1,
                        backgroundColor: party.status === 'ended' ? colors.surfaceLight : neon.rose,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.primaryBtnText,
                        { color: party.status === 'ended' ? colors.textDim : '#fff' },
                      ]}
                    >
                      {busy === 'end' ? 'Ending…' : '■ End party'}
                    </Text>
                  </PressableScale>
                </View>

                <View style={styles.stepperRow}>
                  <Text style={[styles.stepperLabel, { color: colors.textMuted }]}>Episode</Text>
                  <View style={styles.stepper}>
                    <PressableScale
                      scaleTo={0.88}
                      onPress={() => stepEpisode(-1)}
                      style={[styles.stepBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>−</Text>
                    </PressableScale>
                    <Text style={[styles.stepValue, { color: colors.text }]}>{party.episode}</Text>
                    <PressableScale
                      scaleTo={0.88}
                      onPress={() => stepEpisode(1)}
                      style={[styles.stepBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                    >
                      <Text style={[styles.stepBtnText, { color: colors.text }]}>＋</Text>
                    </PressableScale>
                  </View>
                </View>

                {!!party.videoUrl && (
                  <PressableScale
                    scaleTo={0.95}
                    onPress={togglePlayback}
                    style={[styles.ghostBtn, { borderColor: alpha(tint, 0.45), marginTop: 12, alignSelf: 'flex-start' }]}
                  >
                    <Text style={[styles.ghostBtnText, { color: tint }]}>
                      {sync?.isPlaying ? '⏸ Sync pause' : '▶ Sync play'}
                    </Text>
                  </PressableScale>
                )}
              </GlassPanel>
            </FadeInView>
          )}

          {/* Reactions */}
          <FadeInView delay={180}>
            <GlassPanel tint={neon.magenta} style={styles.card}>
              <SectionHeading eyebrow="ROOM VIBE" title="Send a reaction" tint={neon.magenta} />
              <View style={styles.reactionRow}>
                {REACTIONS.map((emoji) => (
                  <PressableScale
                    key={emoji}
                    scaleTo={0.86}
                    onPress={() => react(emoji)}
                    accessibilityLabel={`React ${emoji}`}
                    style={[styles.reactionBtn, { borderColor: colors.border, backgroundColor: colors.background }]}
                  >
                    <Text style={{ fontSize: 22 }}>{emoji}</Text>
                  </PressableScale>
                ))}
              </View>
              <Text style={[styles.reactionNote, { color: colors.textDim }]}>
                Reactions are a local burst on your screen — chat is shared with the room.
              </Text>
            </GlassPanel>
          </FadeInView>

          {/* Chat */}
          <FadeInView delay={210}>
            <GlassPanel tint={tint} style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>Room chat</Text>
                <Text style={[styles.sectionMeta, { color: colors.textDim }]}>
                  {messages.length} messages
                </Text>
              </View>

              <View style={styles.chatList}>
                {messages.length === 0 ? (
                  <Text style={[styles.chatEmpty, { color: colors.textDim }]}>No messages yet. Say hi 👋</Text>
                ) : (
                  messages.map((m) => {
                    const mine = !!user && m.userId === user.id;
                    return (
                      <View key={m.id} style={[styles.msgRow, mine && styles.msgRowMine]}>
                        <Avatar uri={m.avatar} name={m.username} size={24} />
                        <View style={styles.msgCopy}>
                          <View style={styles.msgHead}>
                            <Text style={[styles.msgName, { color: mine ? tint : colors.textMuted }]} numberOfLines={1}>
                              {mine ? 'You' : m.username}
                            </Text>
                            <Text style={[styles.msgTime, { color: colors.textDim }]}>{timeAgo(m.createdAt)}</Text>
                          </View>
                          <Text style={[styles.msgText, { color: colors.text }]}>{m.message}</Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              {user ? (
                <View style={[styles.composer, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Message the room…"
                    placeholderTextColor={colors.textDim}
                    style={[styles.composerInput, { color: colors.text }]}
                    onSubmitEditing={() => void send()}
                    returnKeyType="send"
                    maxLength={500}
                  />
                  <PressableScale
                    scaleTo={0.9}
                    onPress={() => void send()}
                    disabled={!draft.trim() || sending}
                    style={[styles.sendBtn, { backgroundColor: draft.trim() ? tint : colors.surfaceLight }]}
                  >
                    <Text style={[styles.sendText, { color: draft.trim() ? '#0a0a0f' : colors.textDim }]}>
                      {sending ? '…' : 'Send'}
                    </Text>
                  </PressableScale>
                </View>
              ) : (
                <PressableScale
                  scaleTo={0.95}
                  style={[styles.primaryBtn, { backgroundColor: tint, marginTop: 12 }]}
                  onPress={() => navigation.navigate('Login')}
                >
                  <Text style={styles.primaryBtnText}>Sign in to chat</Text>
                </PressableScale>
              )}
            </GlassPanel>
          </FadeInView>

          <PressableScale
            scaleTo={0.97}
            onPress={() => void leave()}
            style={[styles.leaveBtn, { borderColor: alpha(neon.rose, 0.45) }]}
          >
            <Text style={[styles.leaveText, { color: colors.textMuted }]}>
              {isHost ? 'Exit room (you stay host)' : 'Leave party'}
            </Text>
          </PressableScale>
        </ScrollView>

        <View pointerEvents="none" style={styles.floaterLayer}>
          {floaters.map((f) => (
            <FloatingEmoji
              key={f.id}
              id={f.id}
              emoji={f.emoji}
              x={f.x}
              onDone={removeFloater}
            />
          ))}
        </View>
      </KeyboardAvoidingView>

      {/* Video player modal */}
      <Modal visible={videoOpen} animationType="fade" onRequestClose={() => setVideoOpen(false)}>
        <View style={[styles.playerWrap, { backgroundColor: '#111018' }]}>
          <View style={[styles.playerBar, { paddingTop: insets.top + 6, backgroundColor: '#18141f' }]}>
            <Text style={styles.playerTitle} numberOfLines={1}>
              {party.mediaTitle} • EP {party.episode}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {party.videoUrl ? (
                <TouchableOpacity onPress={() => Linking.openURL(party.videoUrl!).catch(() => {})} hitSlop={10}>
                  <Text style={{ color: '#c8b7ff', fontSize: 12, fontWeight: '700' }}>Open</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={() => setVideoOpen(false)} hitSlop={12}>
                <Text style={styles.playerClose}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>
          {party.videoUrl ? (() => {
            const raw = party.videoUrl || '';
            const isDirect = /\.(mp4|webm|ogg|m3u8)(\?|#|$)/i.test(raw) || raw.startsWith('file://') || raw.startsWith('content://') || raw.startsWith('blob:');
            const yt = youtubeId(raw);
            const useHtml = isDirect || !!yt;
            return (
              <WebView
                ref={webViewRef}
                source={useHtml ? { html: buildVideoHtml(raw, !!sync?.isPlaying) } : { uri: raw }}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                allowsFullscreenVideo
                allowFileAccess
                allowFileAccessFromFileURLs
                allowUniversalAccessFromFileURLs
                mixedContentMode="compatibility"
                onLoadEnd={() => { if (useHtml) pushSync(syncRef.current); }}
                style={styles.player}
                startInLoadingState
              />
            );
          })() : null}
        </View>
      </Modal>
      {/* Video source editor */}
      <Modal visible={videoEditor} animationType="slide" transparent onRequestClose={() => setVideoEditor(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.editorWrap}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setVideoEditor(false)} />
          <GlassPanel tint={tint} depth={2} style={styles.editorSheet}>
            <View style={[styles.grabber, { backgroundColor: colors.border }]} />
            <Text style={[styles.cardTitle, { color: colors.text }]}>Video source</Text>
            <Text style={[styles.cardBody, { color: colors.textMuted, marginTop: 4 }]}>
              Paste a YouTube/MP4/HLS link, or pick a local video from your device. Local files play on this device only; use a shared https link so everyone can watch together.
            </Text>
            <TextInput
              value={videoDraft}
              onChangeText={setVideoDraft}
              placeholder="https://... or pick a local video"
              placeholderTextColor={colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.urlInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
            />
            <PressableScale
              scaleTo={0.96}
              onPress={() => void pickLocalVideo()}
              style={[styles.ghostBtn, { borderColor: alpha(tint, 0.4), marginTop: 10, alignSelf: 'flex-start' }]}
            >
              <Text style={[styles.ghostBtnText, { color: tint }]}>Pick local video</Text>
            </PressableScale>
            <PressableScale
              scaleTo={0.97}
              disabled={!videoDraft.trim() || busy === 'video'}
              onPress={() => void saveVideo()}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: videoDraft.trim() ? tint : colors.surfaceLight,
                  marginTop: 14,
                },
              ]}
            >
              <Text style={[styles.primaryBtnText, { color: videoDraft.trim() ? '#0a0a0f' : colors.textDim }]}>
                {busy === 'video' ? 'Saving…' : 'Save source'}
              </Text>
            </PressableScale>
          </GlassPanel>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10, paddingHorizontal: 30 },
  centerIcon: { fontSize: 40 },
  centerTitle: { fontSize: editorial.title, fontWeight: '900' },
  centerText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  roomSkeleton: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  skeletonStats: { flexDirection: 'row', gap: spacing.sm },
  skeletonStat: { flex: 1 },
  skeletonBlock: { marginTop: spacing.sm },
  errorStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorStripText: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  heroWrap: { marginHorizontal: spacing.md, marginTop: spacing.md },
  hero: { height: 204, justifyContent: 'space-between' },
  heroImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  heroScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(5,6,13,0.62)' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  statusText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.9 },
  episodePill: {
    backgroundColor: 'rgba(5,6,13,0.72)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  episodePillText: { color: '#fff', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6 },
  heroBottom: { padding: 16 },
  heroTitle: { color: '#fff', fontSize: editorial.title + 1, fontWeight: '900', lineHeight: 28 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  hostName: { color: 'rgba(255,255,255,0.84)', fontSize: 12, maxWidth: 180 },
  hostDot: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  syncStrip: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, marginTop: spacing.md },
  syncCell: { flex: 1, paddingVertical: 10, paddingHorizontal: 9 },
  syncLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  syncValue: { fontSize: 13.5, fontWeight: '900', marginTop: 4 },
  section: { marginTop: spacing.lg },
  sectionMeta: { fontSize: 12 },
  memberScroll: { paddingHorizontal: spacing.md, gap: spacing.md },
  memberCard: { alignItems: 'center', width: 66 },
  memberRing: { borderWidth: 2, borderRadius: 26, padding: 3 },
  memberName: { fontSize: 11, marginTop: 6, maxWidth: 62 },
  memberBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6, marginTop: 2 },
  card: { marginHorizontal: spacing.md, marginTop: spacing.md, padding: spacing.md + 2 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardBody: { fontSize: 13, lineHeight: 19 },
  tagPill: { borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  rowGap: { flexDirection: 'row', gap: spacing.sm, marginTop: 14 },
  primaryBtn: { borderRadius: radius.card, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  ghostBtn: { borderWidth: 1, borderRadius: radius.card, paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center' },
  ghostBtnText: { fontSize: 13, fontWeight: '800' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md + 2 },
  stepperLabel: { fontSize: 14, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2 },
  stepBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontSize: 18, fontWeight: '900' },
  stepValue: { fontSize: 17, fontWeight: '900', minWidth: 30, textAlign: 'center' },
  reactionRow: { flexDirection: 'row', gap: spacing.sm, marginTop: 12 },
  reactionBtn: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  reactionNote: { fontSize: 11, marginTop: 10, lineHeight: 16 },
  chatList: { marginTop: spacing.sm, gap: 12 },
  chatEmpty: { fontSize: 13.5, paddingVertical: 14, textAlign: 'center' },
  msgRow: { flexDirection: 'row', gap: spacing.sm },
  msgRowMine: { opacity: 1 },
  msgCopy: { flex: 1 },
  msgHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  msgName: { fontSize: 12.5, fontWeight: '800', flexShrink: 1 },
  msgTime: { fontSize: 12 },
  msgText: { fontSize: 14, lineHeight: 20, marginTop: 3 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 14,
  },
  composerInput: { flex: 1, fontSize: 14, paddingVertical: 5, maxHeight: 90 },
  sendBtn: { borderRadius: borderRadius.sm, paddingHorizontal: 14, paddingVertical: 9 },
  sendText: { fontSize: 13, fontWeight: '900' },
  leaveBtn: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.card,
    paddingVertical: 13,
    alignItems: 'center',
  },
  leaveText: { fontSize: 14, fontWeight: '800' },
  floaterLayer: { ...StyleSheet.absoluteFillObject, alignItems: 'center' },
  playerWrap: { flex: 1, backgroundColor: '#111018' },
  player: { flex: 1, backgroundColor: '#111018' },
  playerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 12 },
  playerTitle: { color: '#fff', fontSize: 15, fontWeight: '800', flex: 1, marginRight: 12 },
  playerClose: { color: '#fff', fontSize: 20, fontWeight: '900' },
  editorWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  editorSheet: {
    padding: spacing.md + 2,
    paddingBottom: 28,
    borderTopLeftRadius: radius.stage,
    borderTopRightRadius: panel.notch,
    borderBottomLeftRadius: panel.notch,
  },
  grabber: { width: 42, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  urlInput: { borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 12, marginTop: 14, fontSize: 14 },
});
