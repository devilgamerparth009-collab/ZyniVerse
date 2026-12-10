import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { borderRadius, colors, fontSize, spacing, themed } from '../../theme';
import { alpha, ink, panel, radius } from '../../theme/cinematic';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export const ARENA_MAGENTA = '#ff2d78';
export const ARENA_CYAN = '#22d3ee';
export const ARENA_VIOLET = '#8a5cff';
export const ARENA_AMBER = '#ffb020';
export const ARENA_GREEN = '#34d399';

/** Neon shell shared by the arena hub, detail hero, and create wizard. */
export function ArenaNeonFrame({
  children,
  style,
  accent = ARENA_MAGENTA,
  secondary = ARENA_CYAN,
  active = true,
  corners = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accent?: string;
  secondary?: string;
  active?: boolean;
  corners?: boolean;
}) {
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!active || reducedMotion) {
      pulse.setValue(0.35);
      spin.setValue(0);
      return;
    }
    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1800, useNativeDriver: true, isInteraction: false }),
        Animated.timing(pulse, { toValue: 0.25, duration: 1800, useNativeDriver: true, isInteraction: false }),
      ])
    );
    const halo = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 12000,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    glow.start();
    halo.start();
    return () => {
      glow.stop();
      halo.stop();
    };
  }, [active, pulse, reducedMotion, spin]);

  return (
    <Animated.View
      style={[
        styles.frame,
        style,
        {
          borderColor: alpha(accent, active ? 0.55 : 0.25),
          shadowColor: accent,
          shadowOpacity: active ? 0.16 : 0,
        },
      ]}
    >
      {/* Native-driver glow wash replaces the old JS-thread shadow pulse. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowWash,
          {
            backgroundColor: accent,
            opacity: active ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.04, 0.13] }) : 0,
          },
        ]}
      />
      <View pointerEvents="none" style={styles.topHairline}>
        <View style={[styles.hairlineHalf, { backgroundColor: alpha(ARENA_CYAN, 0.8) }]} />
        <View style={[styles.hairlineHalf, { backgroundColor: alpha(ARENA_MAGENTA, 0.8) }]} />
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.halo,
          {
            borderColor: alpha(secondary, 0.12),
            transform: [
              {
                rotate: spin.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', '360deg'],
                }),
              },
            ],
          },
        ]}
      />
      <View pointerEvents="none" style={[styles.orb, styles.orbLeft, { backgroundColor: alpha(secondary, 0.16) }]} />
      <View pointerEvents="none" style={[styles.orb, styles.orbRight, { backgroundColor: alpha(accent, 0.16) }]} />
      <View pointerEvents="none" style={[styles.inkSpine, { backgroundColor: alpha(accent, 0.9) }]} />
      <View pointerEvents="none" style={[styles.inkSlash, { backgroundColor: alpha(ink.void, 0.4) }]} />
      {corners ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <View style={[styles.corner, styles.cornerTL, { borderColor: ARENA_CYAN }]} />
          <View style={[styles.corner, styles.cornerTR, { borderColor: ARENA_MAGENTA }]} />
          <View style={[styles.corner, styles.cornerBL, { borderColor: ARENA_MAGENTA }]} />
          <View style={[styles.corner, styles.cornerBR, { borderColor: ARENA_CYAN }]} />
        </View>
      ) : null}
      <View style={styles.frameContent}>{children}</View>
    </Animated.View>
  );
}

export function ArenaConsoleLabel({
  label,
  accent = ARENA_CYAN,
}: {
  label: string;
  accent?: string;
}) {
  const dot = useRef(new Animated.Value(1)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      dot.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(dot, { toValue: 0.25, duration: 900, useNativeDriver: true, isInteraction: false }),
        Animated.timing(dot, { toValue: 1, duration: 900, useNativeDriver: true, isInteraction: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [dot, reducedMotion]);

  return (
    <View style={styles.consoleRow}>
      <Animated.View style={[styles.consoleDot, { backgroundColor: accent, opacity: dot }]} />
      <Text style={[styles.consoleText, { color: accent }]}>{label}</Text>
    </View>
  );
}

export function ArenaStatPills({
  items,
  accent = ARENA_CYAN,
}: {
  items: { icon: string; label: string; color?: string }[];
  accent?: string;
}) {
  return (
    <View style={styles.statPillRow}>
      {items.map((item) => (
        <View
          key={`${item.icon}_${item.label}`}
          style={[
            styles.statPill,
            { borderColor: alpha(item.color || accent, 0.35), backgroundColor: alpha(item.color || accent, 0.08) },
          ]}
        >
          <Text style={[styles.statPillIcon, { color: item.color || accent }]}>{item.icon}</Text>
          <Text style={[styles.statPillLabel, { color: colors.textMuted }]}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function ArenaTags({ items }: { items: { icon: string; label: string; color: string }[] }) {
  return (
    <View style={styles.tagRow}>
      {items.map((item) => (
        <View
          key={item.label}
          style={[
            styles.tag,
            { borderColor: alpha(item.color, 0.45), backgroundColor: alpha(item.color, 0.12) },
          ]}
        >
          <View style={[styles.tagDot, { backgroundColor: item.color }]} />
          <Text style={[styles.tagText, { color: item.color }]}>
            {item.label} {item.icon}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function ArenaTicker({
  items,
  accent = ARENA_MAGENTA,
}: {
  items: { text: string; icon?: string; color?: string }[];
  accent?: string;
}) {
  const translate = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || items.length === 0) {
      translate.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(translate, {
        toValue: -420,
        duration: 26000,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [items.length, reducedMotion, translate]);

  const content = [...items, ...items, ...items];
  return (
    <View style={[styles.tickerWindow, { borderTopColor: alpha(accent, 0.2) }]}>
      <Animated.View style={{ transform: [{ translateX: translate }] }}>
        <View style={styles.tickerRow}>
          {content.map((item, index) => (
            <View key={`${item.text}_${index}`} style={styles.tickerItem}>
              <View style={[styles.tickerDot, { backgroundColor: item.color || accent }]} />
              <Text style={[styles.tickerText, { color: item.color || accent }]}>{item.icon} {item.text}</Text>
              <Text style={styles.tickerStar}>✦</Text>
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

export function ArenaStatusPill({
  label,
  badge,
  color,
  hot = false,
}: {
  label: string;
  badge?: string;
  color: string;
  hot?: boolean;
}) {
  return (
    <View
      style={[
        styles.statusPill,
        hot
          ? { borderColor: alpha(ARENA_CYAN, 0.7), backgroundColor: ARENA_VIOLET }
          : { borderColor: alpha(color, 0.6), backgroundColor: alpha(color, 0.12) },
      ]}
    >
      <Text style={[styles.statusText, { color: hot ? '#0a0a0f' : color }]}>
        {badge ? `${badge} ` : ''}{label}
      </Text>
    </View>
  );
}

export function ArenaVoteBar({
  value,
  max,
  color,
  trackColor,
}: {
  value: number;
  max: number;
  color: string;
  trackColor?: string;
}) {
  const width = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  useEffect(() => {
    if (reducedMotion) {
      width.setValue(pct);
      return;
    }
    Animated.timing(width, { toValue: pct, duration: 650, useNativeDriver: false }).start();
  }, [pct, reducedMotion, width]);

  return (
    <View style={[styles.voteTrack, { backgroundColor: trackColor || alpha(colors.text, 0.1) }]}>
      <Animated.View
        style={[
          styles.voteFill,
          {
            backgroundColor: color,
            width: width.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
    </View>
  );
}

const styles = themed(() => ({
  glowWash: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: radius.panel,
    zIndex: 1,
  },
  frame: {
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: panel.notch,
    borderBottomLeftRadius: panel.notch,
    borderBottomRightRadius: radius.panel,
    borderLeftWidth: panel.spine,
    borderLeftColor: alpha(ARENA_MAGENTA, 0.8),
    borderWidth: 1,
    backgroundColor: alpha(colors.surface, 0.72),
    shadowRadius: 18,
    elevation: 10,
    overflow: 'hidden',
  },
  inkSpine: {
    position: 'absolute',
    top: 10,
    bottom: 10,
    left: 0,
    width: 1.5,
    zIndex: 3,
  },
  inkSlash: {
    position: 'absolute',
    top: 12,
    right: 6,
    width: 24,
    height: 2,
    transform: [{ rotate: `${panel.slash}deg` }],
    zIndex: 3,
  },
  frameContent: {
    position: 'relative',
    zIndex: 2,
  },
  topHairline: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    height: 1,
    zIndex: 3,
  },
  hairlineHalf: { flex: 1 },
  halo: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 34,
    top: -92,
    alignSelf: 'center',
    opacity: 0.5,
  },
  orb: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    opacity: 0.55,
  },
  orbLeft: { left: -50, top: 20 },
  orbRight: { right: -50, bottom: 10 },
  corner: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderWidth: 2,
  },
  cornerTL: { top: 8, left: 8, borderRightWidth: 0, borderBottomWidth: 0 },
  cornerTR: { top: 8, right: 8, borderLeftWidth: 0, borderBottomWidth: 0 },
  cornerBL: { bottom: 8, left: 8, borderRightWidth: 0, borderTopWidth: 0 },
  cornerBR: { bottom: 8, right: 8, borderLeftWidth: 0, borderTopWidth: 0 },
  consoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  consoleDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  consoleText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  statPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  statPillIcon: { fontSize: 12, fontWeight: '900' },
  statPillLabel: { fontSize: 12, fontWeight: '700' },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  tagDot: { width: 5, height: 5, borderRadius: 3 },
  tagText: { fontSize: 12, fontWeight: '800' },
  tickerWindow: {
    borderTopWidth: 1,
    backgroundColor: alpha(colors.background, 0.55),
    overflow: 'hidden',
    paddingVertical: spacing.sm,
  },
  tickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  tickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tickerDot: { width: 5, height: 5, borderRadius: 3 },
  tickerText: { fontSize: 12, fontWeight: '800' },
  tickerStar: { color: colors.textDim, fontSize: 12 },
  statusPill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  voteTrack: {
    height: 6,
    borderRadius: borderRadius.full,
    overflow: 'hidden',
  },
  voteFill: {
    height: '100%',
    borderRadius: borderRadius.full,
  },
}));
