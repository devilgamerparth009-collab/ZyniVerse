import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../hooks/useTheme';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { alpha, neon, radius } from '../theme/cinematic';
import NeonSurface from './cinematic/NeonSurface';
import {
  dismissReviewForSession,
  markReviewDone,
  ReviewPromptPayload,
  subscribeReviewPrompt,
  UPTODOWN_REVIEW_URL,
} from '../services/reviewPrompt';

const STARS = [1, 2, 3, 4, 5];

/**
 * Premium Uptodown review sheet.
 * Replaces the old system Alert with an animated, on-brand card that explains
 * why the review matters and opens the Uptodown listing.
 */
export default function ReviewPrompt() {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const tint = colors.primary || neon.violet;

  const [payload, setPayload] = useState<ReviewPromptPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [picked, setPicked] = useState(5);
  const progress = useRef(new Animated.Value(0)).current;
  const starAnims = useRef(STARS.map(() => new Animated.Value(0))).current;

  useEffect(() => subscribeReviewPrompt((next) => {
    setPayload(next);
    setPicked(5);
    setVisible(true);
  }), []);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      progress.setValue(1);
      starAnims.forEach((v) => v.setValue(1));
      return;
    }
    progress.setValue(0);
    starAnims.forEach((v) => v.setValue(0));
    Animated.parallel([
      Animated.spring(progress, {
        toValue: 1,
        tension: 72,
        friction: 11,
        useNativeDriver: true,
      }),
      Animated.stagger(
        55,
        starAnims.map((v) =>
          Animated.spring(v, {
            toValue: 1,
            tension: 90,
            friction: 7,
            useNativeDriver: true,
          })
        )
      ),
    ]).start();
  }, [visible, progress, reducedMotion, starAnims]);

  const close = (remember: boolean) => {
    const finish = () => {
      setVisible(false);
      setPayload(null);
      if (remember) void markReviewDone();
      else dismissReviewForSession();
    };
    if (reducedMotion) {
      finish();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: 180,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(finish);
  };

  const rate = async () => {
    await markReviewDone();
    setVisible(false);
    setPayload(null);
    void Linking.openURL(UPTODOWN_REVIEW_URL).catch(() => {});
  };

  if (!payload) return null;

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close(false)}>
      <Pressable style={styles.backdrop} onPress={() => close(false)}>
        <Pressable style={styles.center} onPress={(e) => e.stopPropagation()}>
          <Animated.View style={{ opacity: progress, transform: [{ translateY }, { scale }], width: '100%' }}>
            <NeonSurface tint={tint} active style={styles.card}>
              <View style={[styles.badge, { backgroundColor: alpha(tint, 0.12), borderColor: alpha(tint, 0.24) }]}>
                <Text style={[styles.badgeText, { color: tint }]}>YOU'RE ON A ROLL</Text>
              </View>

              <Text style={[styles.title, { color: colors.text }]}>Enjoying ZyniVerse?</Text>
              <Text style={[styles.body, { color: colors.textMuted }]}>{payload.message}</Text>

              <View style={styles.stars}>
                {STARS.map((n, i) => {
                  const active = n <= picked;
                  const pop = starAnims[i].interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });
                  return (
                    <Pressable key={n} onPress={() => setPicked(n)} hitSlop={6} accessibilityLabel={`${n} star`}>
                      <Animated.View style={{ transform: [{ scale: pop }] }}>
                        <Ionicons
                          name={active ? 'star' : 'star-outline'}
                          size={30}
                          color={active ? '#FFBF47' : alpha(colors.textDim, 0.7)}
                        />
                      </Animated.View>
                    </Pressable>
                  );
                })}
              </View>

              <View style={[styles.note, { backgroundColor: alpha(colors.surface, 0.7), borderColor: alpha(colors.border, 0.9) }]}>
                <Ionicons name="heart" size={14} color={neon.magenta} />
                <Text style={[styles.noteText, { color: colors.textDim }]}>
                  Takes 10 seconds on Uptodown. It really helps new anime fans find the app.
                </Text>
              </View>

              <Pressable
                onPress={() => void rate()}
                style={[styles.primaryBtn, { backgroundColor: tint, shadowColor: tint }]}
              >
                <Ionicons name="open-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryText}>Rate on Uptodown</Text>
              </Pressable>

              <View style={styles.secondaryRow}>
                <Pressable onPress={() => close(false)} style={styles.secondaryBtn}>
                  <Text style={[styles.secondaryText, { color: colors.textMuted }]}>Not now</Text>
                </Pressable>
                <Pressable onPress={() => close(true)} style={styles.secondaryBtn}>
                  <Text style={[styles.secondaryText, { color: colors.textDim }]}>Already reviewed</Text>
                </Pressable>
              </View>
            </NeonSurface>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 12, 20, 0.42)',
    justifyContent: 'center',
    padding: 20,
  },
  center: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  card: {
    padding: 20,
    borderRadius: radius.panel,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 12,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  body: {
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 8,
  },
  stars: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    marginBottom: 14,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  primaryBtn: {
    marginTop: 16,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 6,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  secondaryBtn: {
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  secondaryText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
