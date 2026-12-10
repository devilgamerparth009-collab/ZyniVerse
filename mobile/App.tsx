import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTabBarMetrics } from './src/hooks/useTabBarHeight';
import AppNavigator from './src/navigation/AppNavigator';
import { navigationRef } from './src/navigation/navigationRef';
import { ThemeProvider, useAppTheme } from './src/theme/ThemeContext';
import { useReducedMotion } from './src/hooks/useReducedMotion';
import AdInterstitial from './src/components/AdInterstitial';
import SupportAd from './src/components/SupportAd';
import ReviewPrompt from './src/components/ReviewPrompt';
import GlassPanel from './src/components/cinematic/GlassPanel';
import {
  handleIncomingDeepLink,
  readInitialDeepLink,
  subscribeToDeepLinks,
} from './src/services/deepLinks';
import {
  autoPrepareUpdate,
  getReadyUpdate,
  installUpdate,
  openInstallPermissionSettings,
  remindLater,
  shouldPromptUpdate,
  UpdateRelease,
} from './src/services/updater';
import { applyOtaUpdate, checkAndFetchOtaUpdate } from './src/services/otaUpdates';
import { startReviewPromptSession } from './src/services/reviewPrompt';
import { getCurrentUser } from './src/services/api';
import { auraTint } from './src/theme/cinematic';

function RootNavigator() {
  const { navTheme, mode, colors } = useAppTheme();
  const { tabBarHeight } = useTabBarMetrics();
  const reducedMotion = useReducedMotion();

  // Personal Aura: the app's ambient light follows the signed-in fan, so the
  // shell feels grown rather than themed. Stays deterministic and offline-safe.
  const [aura, setAura] = useState(() => auraTint(1, 0));
  useEffect(() => {
    let alive = true;
    getCurrentUser()
      .then((user) => {
        if (!alive || !user?.id) return;
        let seed = 0;
        for (const char of user.id) seed = (seed * 31 + char.charCodeAt(0)) % 997;
        setAura(auraTint(1 + (seed % 9), seed % 15));
      })
      .catch(() => {
        // Offline / signed out: the default aura is intentional.
      });
    return () => {
      alive = false;
    };
  }, []);

  // When the theme changes, flash the new background colour once so the
  // switch is unmistakable even on screens that keep static styles.
  const flash = useRef(new Animated.Value(0)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reducedMotion) {
      flash.setValue(0);
      return;
    }
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 520, useNativeDriver: true }).start();
  }, [mode, flash, reducedMotion]);

  // Native links queue until the splash has handed over to the main tabs.
  useEffect(() => {
    const unsubscribe = subscribeToDeepLinks((url) => handleIncomingDeepLink(url));
    void readInitialDeepLink().then((url) => {
      if (url) handleIncomingDeepLink(url);
    });
    return unsubscribe;
  }, []);

  // Review ask: one gentle nudge after ~1 minute of real use in each app open.
  // "Not now" rests until the next cold start; Rate / Already reviewed is
  // remembered permanently and opens the published Uptodown listing.
  useEffect(() => startReviewPromptSession(), []);

  // OTA (JS/assets) update: small download, no full APK. Applies on restart.
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      const status = await checkAndFetchOtaUpdate();
      if (!alive || status.kind !== 'downloaded') return;
      Alert.alert(
        'Update ready',
        'A small in-app update was downloaded. Restart now to apply it (no full APK download).',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart now', onPress: () => { void applyOtaUpdate(); } },
        ]
      );
    }, 3500);
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  // In-app APK updater. Launch never blocks on the network: the check runs a
  // few seconds after the UI is interactive, downloads quietly from GitHub
  // Releases, and then a small floating card offers a one-tap install.
  // Announcement content is bundled, so no website call is needed for it.
  const [release, setRelease] = useState<UpdateRelease | null>(null);
  const [bannerVisible, setBannerVisible] = useState(false);
  const bannerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      const existing = await getReadyUpdate();
      // Always ask the server first: a cached APK from an older release must
      // never resurrect an update card after the user skipped it or installed
      // that version from somewhere else.
      const latest = (await autoPrepareUpdate()) || existing?.release || null;
      if (!alive || !latest?.updateAvailable) return;
      if (!(await shouldPromptUpdate(latest))) return;
      setRelease(latest);
      setBannerVisible(true);
    }, 5000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      bannerAnim.setValue(bannerVisible ? 1 : 0);
      return;
    }
    Animated.timing(bannerAnim, {
      toValue: bannerVisible ? 1 : 0,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [bannerVisible, bannerAnim, reducedMotion]);

  const install = async () => {
    const ready = await getReadyUpdate(release);
    if (!ready?.uri) {
      Alert.alert(
        'Update available',
        'The download is still in progress. Open Settings → App update to check its status.'
      );
      return;
    }
    const opened = await installUpdate(ready.uri);
    if (!opened) {
      Alert.alert(
        'Allow installs',
        'Android needs permission to install this update. Turn on “Allow from this source”, then tap Install again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open settings', onPress: () => openInstallPermissionSettings() },
        ]
      );
    }
  };

  const later = async () => {
    setBannerVisible(false);
    if (release) await remindLater(release.latestVersionCode);
  };

  return (
    <View style={{ flex: 1, backgroundColor: navTheme.colors.background }}>
      <NavigationContainer ref={navigationRef} theme={navTheme as any}>
        <AppNavigator />
      </NavigationContainer>

      <Animated.View
        pointerEvents="none"
        style={{
          ...StyleSheetAbsoluteFill,
          backgroundColor: navTheme.colors.background,
          opacity: flash,
        }}
      />
      <StatusBar style={(mode === 'light' || mode === 'default') ? 'dark' : 'light'} />
      {/* Automatic frequency-capped ad + user-initiated support ad. */}
      <AdInterstitial />
      <SupportAd />
      <ReviewPrompt />

      {release && (
        <Animated.View
          pointerEvents={bannerVisible ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            left: 14,
            right: 14,
            bottom: tabBarHeight + 12,
            opacity: bannerAnim,
            transform: [
              {
                translateY: bannerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [24, 0],
                }),
              },
            ],
          }}
        >
          <GlassPanel
            tint={aura}
            depth={2}
            active
            shimmer={!reducedMotion}
            style={{
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: `${colors.primary}22`,
              }}
            >
              <Text style={{ fontSize: 20 }}>⬆️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14 }}>
                ZyniVerse {release.latestVersionName} ready
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                Installs over the top — your lists and data stay intact.
              </Text>
            </View>
            <TouchableOpacity
              onPress={install}
              activeOpacity={0.85}
              style={{
                backgroundColor: colors.primary,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 9,
              }}
            >
              <Text style={{ color: '#0a0a0f', fontWeight: '900', fontSize: 12 }}>Install</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={later}
              accessibilityLabel="Remind me later"
              style={{ paddingHorizontal: 4, paddingVertical: 8 }}
            >
              <Text style={{ color: colors.textDim, fontSize: 16, fontWeight: '800' }}>✕</Text>
            </TouchableOpacity>
          </GlassPanel>
        </Animated.View>
      )}
    </View>
  );
}

const StyleSheetAbsoluteFill = {
  position: 'absolute' as const,
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
};

function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootNavigator />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default App;
