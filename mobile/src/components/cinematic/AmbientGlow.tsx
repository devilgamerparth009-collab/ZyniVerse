import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../hooks/useTheme';

interface Props {
  /** First aura colour. Defaults to violet. */
  tint?: string;
  /** Second aura colour. Defaults to blue. */
  tintAlt?: string;
  /** Opacity multiplier for the aura wash. */
  intensity?: number;
  /** Kept for call-site compatibility. The glow is calm by design. */
  still?: boolean;
}

function isDarkColor(hex: string): boolean {
  const value = (hex || '').replace('#', '');
  if (value.length < 6) return true;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return true;
  const luma = (r * 299 + g * 587 + b * 114) / 1000;
  return luma < 128;
}

/**
 * Soft ambient light wash.
 *
 * Painted as two large radial gradients instead of hard-edged floating orbs, so
 * the background reads as gentle studio lighting rather than bubbles drifting
 * behind the content. Stays completely still to keep text crisp and calm.
 */
export default function AmbientGlow({
  tint = '#8B7CFF',
  tintAlt = '#7AA7FF',
  intensity = 1,
}: Props) {
  const { colors } = useTheme();
  const light = !isDarkColor(colors.background);
  const strength = (light ? 0.16 : 0.26) * Math.max(0, intensity);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="ambientWarm" cx="82%" cy="2%" r="72%">
            <Stop offset="0" stopColor={tint} stopOpacity={strength} />
            <Stop offset="0.5" stopColor={tint} stopOpacity={strength * 0.32} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="ambientCool" cx="6%" cy="92%" r="68%">
            <Stop offset="0" stopColor={tintAlt} stopOpacity={strength * 0.72} />
            <Stop offset="0.5" stopColor={tintAlt} stopOpacity={strength * 0.22} />
            <Stop offset="1" stopColor={tintAlt} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#ambientWarm)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#ambientCool)" />
      </Svg>
    </View>
  );
}
