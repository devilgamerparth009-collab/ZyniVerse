import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import FadeInView from '../components/FadeInView';
import { api } from '../services/api';
import { spacing, borderRadius } from '../theme';
import { canLoadInAppWebView, internalPath, SAFE_WEB_ORIGIN } from '../utils/safeLinks';

const BASE = SAFE_WEB_ORIGIN;

type Source = { uri: string; headers?: Record<string, string> };

/** Path (+ query) of a zyverse.in URL, used as the post-sign-in destination. */
function nextPathFor(target: string): string {
  try {
    const url = new URL(target);
    if (url.origin === BASE) return `${url.pathname}${url.search}`;
  } catch {
    /* not an absolute URL */
  }
  return '/';
}

export default function WebScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors, isLaunch } = useTheme();
  const tint = isLaunch ? '#22d3ee' : colors.primary;

  const path: string | undefined = route.params?.path;
  const title: string = route.params?.title || 'ZyniVerse';
  /** Signed-in pages need the app's session copied into the WebView first. */
  const needsAuth: boolean = !!route.params?.auth;

  // Only same-origin paths are accepted. Even if a caller passes a foreign URL
  // by mistake, it is reduced to a local ZyniVerse path before it reaches the
  // WebView.
  const targetUrl = useMemo(() => `${BASE}${internalPath(path)}`, [path]);

  const webRef = useRef<WebView>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();
  const [source, setSource] = useState<Source | null>(
    needsAuth ? null : { uri: targetUrl }
  );
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);

  // Hand the session to the WebView. Everything stays inside the app: when the
  // app is signed in we mint a short-lived bridge token and let the website set
  // a real cookie on its own origin, so signed-in pages render correctly even
  // on devices whose WebView does not share the native cookie jar. Signed-out
  // visitors get the website's login page *inside* the WebView — never an
  // external browser.
  useEffect(() => {
    if (!needsAuth) {
      setSource({ uri: targetUrl });
      return;
    }

    let cancelled = false;
    setSource(null);
    setLoading(true);

    (async () => {
      const loggedIn = await api.auth.isLoggedIn();
      if (cancelled) return;

      if (loggedIn) {
        const token = await api.auth.webBridgeToken();
        if (cancelled) return;
        if (token) {
          const next = nextPathFor(targetUrl);
          setSource({
            uri: `${BASE}/auth/mobile-web?t=${encodeURIComponent(token)}&next=${encodeURIComponent(next)}`,
          });
          return;
        }
        // Token mint failed (offline / old server build): load the page
        // directly and let the shared platform cookie jar authenticate it.
        setSource({ uri: targetUrl });
        return;
      }

      const next = nextPathFor(targetUrl);
      if (!cancelled) {
        setSource({ uri: `${BASE}/login?next=${encodeURIComponent(next)}` });
      }
    })().catch(() => {
      if (!cancelled) setSource({ uri: targetUrl });
    });

    return () => {
      cancelled = true;
    };
  }, [needsAuth, targetUrl]);

  const onLoadProgress = useCallback(
    ({ nativeEvent }: any) => {
      if (reducedMotion) {
        progress.setValue(nativeEvent.progress);
        return;
      }
      Animated.timing(progress, {
        toValue: nativeEvent.progress,
        duration: 180,
        useNativeDriver: false,
      }).start();
    },
    [progress, reducedMotion]
  );

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AmbientGlow tint={tint} tintAlt="#a855f7" intensity={0.6} />
      {/* Header */}
      <NeonSurface tint={tint} style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          onPress={() => navigation.goBack()}
        >
          <Text style={[styles.iconText, { color: colors.text }]}>‹</Text>
        </TouchableOpacity>

        <View style={{ flex: 1, paddingHorizontal: 10 }}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.host, { color: colors.textDim }]} numberOfLines={1}>
            {targetUrl.replace(/^https?:\/\//, '')}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          onPress={() => {
            setFailed(false);
            setLoading(true);
            setSource({ uri: `${BASE}/` });
          }}
        >
          <Text style={[styles.iconTextSmall, { color: colors.text }]}>⌂</Text>
        </TouchableOpacity>
      </NeonSurface>

      {/* Progress bar */}
      <View style={[styles.progressTrack, { backgroundColor: colors.surface }]}>
        <Animated.View style={[styles.progressBar, { width: barWidth, backgroundColor: tint }]} />
      </View>

      {failed ? (
        <FadeInView delay={0} from="up" style={styles.chromeWrap}>
          <NeonSurface tint={tint} active style={styles.chromePanel}>
            <View style={styles.center}>
              <Text style={{ fontSize: 40 }}>📡</Text>
              <Text style={[styles.failTitle, { color: colors.text }]}>Could not load this page</Text>
              <Text style={[styles.failText, { color: colors.textMuted }]}>
                Check your connection and tap “Try again”. Everything stays inside the app.
              </Text>
              <TouchableOpacity
                style={[styles.retry, { backgroundColor: tint }]}
                onPress={() => {
                  setFailed(false);
                  setLoading(true);
                  webRef.current?.reload();
                }}
              >
                <Text style={styles.retryText}>Try again</Text>
              </TouchableOpacity>
            </View>
          </NeonSurface>
        </FadeInView>
      ) : !source ? (
        <FadeInView delay={40} from="up" style={styles.chromeWrap}>
          <NeonSurface tint={tint} style={styles.chromePanel}>
            <View style={styles.center}>
              <ActivityIndicator color={tint} size="large" />
              <Text style={[styles.failText, { color: colors.textMuted }]}>Preparing your session…</Text>
            </View>
          </NeonSurface>
        </FadeInView>
      ) : (
        <WebView
          ref={webRef}
          source={source}
          style={{ flex: 1, backgroundColor: colors.background }}
          onShouldStartLoadWithRequest={(request) => canLoadInAppWebView(request.url)}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
          onLoadProgress={onLoadProgress}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => {
            setLoading(false);
            if (reducedMotion) {
              progress.setValue(0);
              return;
            }
            Animated.timing(progress, { toValue: 0, duration: 250, useNativeDriver: false }).start();
          }}
          onError={() => {
            setLoading(false);
            setFailed(true);
          }}
          onNavigationStateChange={(nav) => setCanGoBack(nav.canGoBack)}
          renderLoading={() => (
            <View style={styles.center}>
              <ActivityIndicator color={tint} size="large" />
            </View>
          )}
          startInLoadingState
        />
      )}

      {/* Bottom toolbar */}
      <NeonSurface
        tint={tint}
        style={[styles.toolbar, { paddingBottom: insets.bottom + 8 }]}
      >
        <TouchableOpacity
          style={styles.toolBtn}
          disabled={!canGoBack}
          onPress={() => webRef.current?.goBack()}
        >
          <Text style={[styles.toolText, { color: canGoBack ? colors.text : colors.textDim }]}>‹ Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolBtn} onPress={() => webRef.current?.reload()}>
          <Text style={[styles.toolText, { color: colors.text }]}>⟳ Reload</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.toolBtn} onPress={() => navigation.goBack()}>
          <Text style={[styles.toolText, { color: tint }]}>✕ Close</Text>
        </TouchableOpacity>
      </NeonSurface>

      {loading && !failed && (
        <View pointerEvents="none" style={styles.loadingPillWrap}>
          <NeonSurface tint={tint} style={styles.loadingPill}>
            <Text style={[styles.loadingPillText, { color: tint }]}>Loading…</Text>
          </NeonSurface>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingBottom: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: { fontSize: 24, lineHeight: 26, marginTop: -2 },
  iconTextSmall: { fontSize: 17, fontWeight: '700' },
  title: { fontSize: 14, fontWeight: '800' },
  host: { fontSize: 12, marginTop: 1 },
  progressTrack: { height: 2, width: '100%' },
  progressBar: { height: 2 },
  chromeWrap: { flex: 1, margin: spacing.md },
  chromePanel: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  failTitle: { fontSize: 16, fontWeight: '800' },
  failText: { fontSize: 12, textAlign: 'center', lineHeight: 17 },
  retry: { marginTop: 8, borderRadius: borderRadius.md, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: '#0b0b10', fontSize: 12, fontWeight: '900' },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 8,
  },
  toolBtn: { paddingHorizontal: 14, paddingVertical: 6 },
  toolText: { fontSize: 12, fontWeight: '700' },
  loadingPillWrap: {
    position: 'absolute',
    top: 96,
    alignSelf: 'center',
  },
  loadingPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  loadingPillText: { fontSize: 12, fontWeight: '800' },
});
