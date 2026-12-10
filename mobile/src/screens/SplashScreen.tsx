import React, { useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  StatusBar,
  Image,
  Easing,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { flushPendingDeepLink, markSplashComplete } from '../services/deepLinks';
import { alpha, isDarkColor, neon } from '../theme/cinematic';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import appConfig from '../../app.json';

const { width } = Dimensions.get('window');
const WORDMARK = 'ZyniVerse'.split('');
const APP_VERSION = appConfig?.expo?.version ?? '1.6.5';

/**
 * Three plain-language promises. The splash should answer "what is this app
 * for?" before the home screen appears — not just show a logo.
 */
const CAPABILITIES = [
  { key: 'discover', emoji: '🔎', title: 'Discover', sub: 'Trending, seasonal & hidden gems', tint: neon.cyan },
  { key: 'track', emoji: '📌', title: 'Track', sub: 'Watchlist, ratings & episode progress', tint: neon.violet },
  { key: 'fandom', emoji: '💬', title: 'Fandom', sub: 'Forum, clubs, polls & real events', tint: neon.magenta },
];

export default function SplashScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const accent = colors.primary || neon.violet;
  const accentAlt = colors.accent || neon.magenta;
  const dark = isDarkColor(colors.background);

  const exitOpacity = useRef(new Animated.Value(1)).current;
  const exitScale = useRef(new Animated.Value(1)).current;
  const markIn = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.9)).current;
  const taglineIn = useRef(new Animated.Value(0)).current;
  const taglineLift = useRef(new Animated.Value(10)).current;
  const letterAnims = useRef(WORDMARK.map(() => new Animated.Value(0))).current;
  const capAnims = useRef(CAPABILITIES.map(() => new Animated.Value(0))).current;
  const progress = useRef(new Animated.Value(0)).current;
  const ringSpin = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.4)).current;

  const finish = useCallback(() => {
    markSplashComplete();
    navigation.replace('MainTabs');
    setTimeout(flushPendingDeepLink, 0);
  }, [navigation]);

  useEffect(() => {
    if (reducedMotion) {
      markIn.setValue(1);
      logoScale.setValue(1);
      taglineIn.setValue(1);
      taglineLift.setValue(0);
      letterAnims.forEach((v) => v.setValue(1));
      capAnims.forEach((v) => v.setValue(1));
      progress.setValue(1);
      const quickTimer = setTimeout(finish, 700);
      return () => clearTimeout(quickTimer);
    }

    Animated.parallel([
      Animated.timing(markIn, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(logoScale, {
        toValue: 1,
        tension: 74,
        friction: 11,
        useNativeDriver: true,
      }),
    ]).start();

    Animated.stagger(
      36,
      letterAnims.map((v) =>
        Animated.timing(v, {
          toValue: 1,
          duration: 400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        })
      )
    ).start();

    Animated.sequence([
      Animated.delay(360),
      Animated.parallel([
        Animated.timing(taglineIn, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.timing(taglineLift, {
          toValue: 0,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    Animated.stagger(
      140,
      capAnims.map((v) =>
        Animated.sequence([
          Animated.delay(120),
          Animated.timing(v, {
            toValue: 1,
            duration: 380,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      )
    ).start();

    Animated.timing(progress, {
      toValue: 1,
      duration: 1900,
      delay: 320,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();

    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(exitOpacity, { toValue: 0, duration: 340, useNativeDriver: true }),
        Animated.timing(exitScale, {
          toValue: 1.03,
          duration: 340,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(finish);
    }, 2480);

    return () => clearTimeout(timer);
  }, [
    capAnims,
    exitOpacity,
    exitScale,
    finish,
    letterAnims,
    logoScale,
    markIn,
    progress,
    reducedMotion,
    taglineIn,
    taglineLift,
  ]);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });


  useEffect(() => {
    if (reducedMotion) { ringSpin.setValue(0); glowPulse.setValue(0.5); return; }
    const spin = Animated.loop(Animated.timing(ringSpin, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }));
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(glowPulse, { toValue: 0.9, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(glowPulse, { toValue: 0.35, duration: 1400, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    spin.start(); pulse.start();
    return () => { spin.stop(); pulse.stop(); };
  }, [glowPulse, reducedMotion, ringSpin]);
  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          opacity: exitOpacity,
          transform: [{ scale: exitScale }],
        },
      ]}
    >
      <StatusBar
        barStyle={dark ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <AmbientGlow tint={accent} tintAlt={accentAlt} intensity={1.15} />

      <View style={styles.content}>
        <Animated.View
          style={[
            styles.eyebrowPill,
            {
              backgroundColor: alpha(accent, 0.1),
              borderColor: alpha(accent, 0.2),
              opacity: markIn,
              transform: [
                { translateY: markIn.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
              ],
            },
          ]}
        >
          <Text style={[styles.eyebrow, { color: accent }]}>✨ YOUR ANIME UNIVERSE</Text>
        </Animated.View>

        <View style={styles.logoWrap}>
          <Animated.View style={[styles.logoGlow, { backgroundColor: accent, opacity: glowPulse, transform: [{ scale: logoScale }] }]} />
          <Animated.View style={[styles.logoRing, { borderColor: alpha(accent, 0.35), transform: [{ rotate: ringSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }, { scale: logoScale }] }]}>
            <View style={[styles.ringDot, { backgroundColor: accentAlt }]} />
          </Animated.View>
          <Animated.View
            style={[
              styles.logoTile,
              {
                backgroundColor: alpha(colors.surface, 0.92),
                borderColor: alpha(accent, 0.24),
                shadowColor: accent,
                opacity: markIn,
                transform: [
                  { translateY: markIn.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
                  { scale: logoScale },
                ],
              },
            ]}
          >
            <Image
              source={require('../assets/logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </Animated.View>
        </View>

        <View style={styles.wordmark}>
          {WORDMARK.map((letter, i) => (
            <Animated.Text
              key={`${letter}-${i}`}
              style={[
                styles.brandLetter,
                {
                  color: colors.text,
                  opacity: letterAnims[i],
                  transform: [
                    {
                      translateY: letterAnims[i].interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              {letter}
            </Animated.Text>
          ))}
        </View>

        <Animated.Text
          style={[
            styles.tagline,
            {
              color: colors.textMuted,
              opacity: taglineIn,
              transform: [{ translateY: taglineLift }],
            },
          ]}
        >
          Discover anime, track every episode, and talk with fans — all in one place.
        </Animated.Text>

        <View style={styles.capList}>
          {CAPABILITIES.map((cap, i) => (
            <Animated.View
              key={cap.key}
              style={[
                styles.capRow,
                {
                  backgroundColor: alpha(colors.surface, 0.72),
                  borderColor: alpha(colors.border, 0.85),
                  opacity: capAnims[i],
                  transform: [
                    {
                      translateX: capAnims[i].interpolate({
                        inputRange: [0, 1],
                        outputRange: [18, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <View
                style={[
                  styles.capIcon,
                  {
                    backgroundColor: alpha(cap.tint, 0.14),
                    borderColor: alpha(cap.tint, 0.26),
                  },
                ]}
              >
                <Text style={styles.capEmoji}>{cap.emoji}</Text>
              </View>
              <View style={styles.capCopy}>
                <Text style={[styles.capTitle, { color: colors.text }]}>{cap.title}</Text>
                <Text style={[styles.capSub, { color: colors.textMuted }]} numberOfLines={1}>
                  {cap.sub}
                </Text>
              </View>
              <Text style={[styles.capArrow, { color: cap.tint }]}>›</Text>
            </Animated.View>
          ))}
        </View>
      </View>

      <View style={styles.loadingWrap}>
        <View style={[styles.loadingTrack, { backgroundColor: alpha(accent, 0.12) }]}>
          <Animated.View
            style={[styles.loadingFill, { width: barWidth, backgroundColor: accent }]}
          />
        </View>
        <Text style={[styles.loadingText, { color: colors.textDim }]}>
          Preparing your space…
        </Text>
      </View>

      <Text
        style={[
          styles.versionTag,
          { color: colors.textDim, marginBottom: insets.bottom + 18 },
        ]}
      >
        ZyniVerse  •  v{APP_VERSION}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 26,
    width: '100%',
    maxWidth: 420,
  },
  eyebrowPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 18,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  logoWrap: {
    width: 170,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  logoGlow: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  logoRing: {
    position: 'absolute',
    width: 156,
    height: 156,
    borderRadius: 78,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  ringDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: -4,
  },
  logoTile: {
    width: 92,
    height: 92,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 26,
    elevation: 12,
  },
  logoImage: {
    width: 64,
    height: 64,
    borderRadius: 18,
  },
  wordmark: {
    flexDirection: 'row',
    marginTop: 22,
  },
  brandLetter: {
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  tagline: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 21,
    marginTop: 12,
    textAlign: 'center',
    maxWidth: 320,
  },
  capList: {
    width: '100%',
    marginTop: 24,
    gap: 10,
  },
  capRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  capIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capEmoji: {
    fontSize: 17,
  },
  capCopy: {
    flex: 1,
    minWidth: 0,
  },
  capTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  capSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  capArrow: {
    fontSize: 20,
    fontWeight: '700',
    marginRight: 2,
  },
  loadingWrap: {
    width: width * 0.56,
    maxWidth: 260,
    alignItems: 'center',
    marginTop: 10,
  },
  loadingTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  loadingFill: {
    height: 4,
    borderRadius: 999,
  },
  loadingText: {
    fontSize: 12,
    marginTop: 12,
    fontWeight: '500',
  },
  versionTag: {
    marginTop: 14,
    fontSize: 12,
    letterSpacing: 0.4,
    textAlign: 'center',
  },
});
