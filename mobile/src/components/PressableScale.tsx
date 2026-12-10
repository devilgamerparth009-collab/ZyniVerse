import React, { useRef } from 'react';
import { Animated, Easing, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useTheme } from '../hooks/useTheme';
import { alpha, motion } from '../theme/cinematic';

interface Props {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Ink-ripple colour. Defaults to the active theme's primary accent. */
  tint?: string;
  /** Clip radius for the ripple; matches most panel/chip surfaces. */
  rippleRadius?: number;
}

/**
 * Pressable with springy squish plus a manga ink-ripple. Transform/opacity stay
 * on the native driver so the whole app stays smooth while images load. Reduce
 * motion users get instant, animation-free feedback.
 */
export default function PressableScale({
  children,
  onPress,
  style,
  scaleTo = 0.96,
  disabled,
  accessibilityLabel,
  tint,
  rippleRadius = 18,
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const reducedMotion = useReducedMotion();
  const { colors } = useTheme();
  const rippleColor = tint || colors.primary;

  const animate = (to: number) => {
    if (reducedMotion) {
      scale.setValue(to);
      return;
    }
    Animated.spring(scale, {
      toValue: to,
      useNativeDriver: true,
      speed: 42,
      bounciness: 5,
    }).start();
  };

  const inkRipple = () => {
    if (reducedMotion || disabled) return;
    ripple.setValue(0);
    Animated.timing(ripple, {
      toValue: 1,
      duration: motion.base + 80,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const rippleOpacity = ripple.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 0.3, 0],
  });
  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1.35] });

  return (
    <Pressable
      onPressIn={() => {
        animate(scaleTo);
        inkRipple();
      }}
      onPressOut={() => animate(1)}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      style={style}
    >
      <Animated.View style={[{ transform: [{ scale }] }]}>
        {children}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            {
              borderRadius: rippleRadius,
              backgroundColor: alpha(rippleColor, 0.22),
              opacity: rippleOpacity,
              transform: [{ scale: rippleScale }],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}
