import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { motion } from '../theme/cinematic';

interface Props {
  children: React.ReactNode;
  /** Milliseconds to wait before the panel snaps in. */
  delay?: number;
  duration?: number;
  /** Travel distance in pixels for the panel wipe. */
  offset?: number;
  /** Direction the ink wipe enters from. */
  from?: 'left' | 'right' | 'up';
  style?: StyleProp<ViewStyle>;
}

/**
 * Ink → Neon panel reveal. Content does not just fade: it slides in like a
 * manga panel being dropped onto the page, with a small ink-skew that settles.
 * Reduced-motion users get the final state immediately.
 */
export default function FadeInView({
  children,
  delay = 0,
  duration = motion.base,
  offset = 18,
  from = 'left',
  style,
}: Props) {
  const progress = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    }).start();
  }, [progress, delay, duration, reducedMotion]);

  const travel = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'right' ? offset : from === 'up' ? 0 : -offset, 0],
  });
  const lift = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'up' ? offset : 0, 0],
  });
  const skew = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'right' ? '-2.5deg' : '2.5deg', '0deg'],
  });
  const spread = progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            { translateX: travel },
            { translateY: lift },
            { scale: spread },
            { skewX: skew },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
