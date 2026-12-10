import { colors, spacing, borderRadius } from './index';

/**
 * Premium Light Glass design language.
 *
 * Tokens are the single source of truth for the app-wide UI. The language is
 * clean and anime-friendly: frosted glass surfaces, soft depth, rounded shapes,
 * and gentle accent color. Tokens stay framework-free so screens/primitives can
 * share one rhythm.
 */

/** Accent palette (anime premium). */
export const neon = {
  cyan: '#35C7FF',
  blue: '#6EA8FF',
  violet: '#7C6CFF',
  indigo: '#6D5EF6',
  magenta: '#FF5FA2',
  rose: '#FF8FB7',
  amber: '#FFBF69',
  green: '#5ED6A3',
} as const;

/** Neutral ink/paper palette used by components. */
export const ink = {
  void: '#FFF8F3',
  panel: '#FFFFFF',
  line: '#1F2430',
  soft: '#667085',
  wash: 'rgba(255,255,255,0.72)',
} as const;

/** Surface geometry. Rounded glass, minimal "cut" styling. */
export const panel = {
  notch: 18,
  spine: 0,
  stroke: 1,
  slash: 0,
} as const;

/** Motion rhythm. Entrances stay snappy; ambient loops are slow and quiet. */
export const motion = {
  micro: 120,
  quick: 180,
  base: 240,
  standard: 240,
  expressive: 360,
  stagger: 60,
  /** One full cycle for slow ambient motion (auras, rings). */
  ambient: 9000,
} as const;

/** Consistent spacing scale so screens stop hand-picking random gaps. */
export const space = {
  hair: 4,
  tight: 8,
  cozy: 12,
  comfortable: 16,
  section: 24,
  stage: 36,
} as const;

/** Elevated radii - softer corners read as more premium. */
export const radius = {
  chip: borderRadius.full,
  card: 18,
  panel: 22,
  stage: 28,
} as const;

export function isDarkColor(hex: string): boolean {
  const normalized = (hex || '').replace('#', '');
  if (normalized.length < 6) return false;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return false;
  const luma = (r * 299 + g * 587 + b * 114) / 1000;
  return luma < 128;
}

/** True when a background colour is bright enough to need dark ink. */
export function isLightColor(hex: string): boolean {
  if (!hex) return false;
  return !isDarkColor(hex);
}

/** Convert a hex or rgba colour to rgba with a custom alpha. */
export function alpha(color: string, opacity: number): string {
  if (color.startsWith('rgba')) {
    return color.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, `rgba($1,$2,$3,${opacity})`);
  }
  if (color.startsWith('rgb(')) {
    return color.replace(/rgb\(([^,]+),([^,]+),([^)]+)\)/, `rgba($1,$2,$3,${opacity})`);
  }
  const normalized = color.replace('#', '');
  if (normalized.length < 6) return color;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if ([r, g, b].some((value) => Number.isNaN(value))) return color;
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/** Theme-aware glass surface helper. */
export function glass(
  themeColors: { surface: string; border: string; background?: string },
  tint: string = neon.violet,
  strength = 0.86
) {
  const dark = isDarkColor(themeColors.background || themeColors.surface);
  return {
    backgroundColor: alpha(themeColors.surface, dark ? strength : 0.82),
    borderColor: dark ? alpha(tint, 0.28) : alpha('#FFFFFF', 0.9),
    borderWidth: 1,
    borderRadius: radius.card,
  };
}

/**
 * Signature surface: premium glass card. Name kept for compatibility.
 */
export function inkPanel(
  themeColors: { surface: string; border: string; background?: string },
  tint: string = neon.violet,
  active = false
) {
  const dark = isDarkColor(themeColors.background || themeColors.surface);
  return {
    backgroundColor: dark
      ? alpha(themeColors.surface, active ? 0.96 : 0.9)
      : alpha('#FFFFFF', active ? 0.86 : 0.72),
    borderColor: dark ? alpha(tint, active ? 0.55 : 0.28) : alpha(active ? tint : '#DDE3F0', active ? 0.45 : 0.9),
    borderWidth: 1,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderBottomLeftRadius: radius.panel,
    borderBottomRightRadius: radius.panel,
  };
}

/**
 * Editorial type scale.
 */
export const editorial = {
  kicker: 10,
  display: 40,
  headline: 28,
  title: 20,
  body: 13,
} as const;

/**
 * Glass surface: translucent frosted panel with soft depth.
 */
export function glassPanel(
  themeColors: { surface: string; border: string; background?: string },
  tint: string = neon.violet,
  depth: 1 | 2 = 1
) {
  const dark = isDarkColor(themeColors.background || themeColors.surface);
  return {
    backgroundColor: dark
      ? alpha(themeColors.surface, depth === 2 ? 0.72 : 0.84)
      : alpha('#FFFFFF', depth === 2 ? 0.82 : 0.68),
    borderColor: dark ? alpha(tint, depth === 2 ? 0.35 : 0.22) : alpha('#FFFFFF', 0.95),
    borderWidth: 1,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderBottomLeftRadius: radius.panel,
    borderBottomRightRadius: radius.panel,
    ...lift(dark ? tint : '#8A93A8', dark ? (depth === 2 ? 0.22 : 0.14) : (depth === 2 ? 0.12 : 0.08), depth === 2 ? 14 : 8),
  };
}

/** Soft halo used behind hero art and active selectors. */
export function halo(tint: string, opacity = 0.18) {
  return {
    backgroundColor: alpha(tint, opacity),
    borderRadius: 9999,
  };
}

/** Shadow that reads as "floating above the page" rather than a hard border. */
export function lift(tint = '#000000', opacity = 0.45, height = 12) {
  return {
    shadowColor: tint,
    shadowOffset: { width: 0, height },
    shadowOpacity: opacity,
    shadowRadius: height + 4,
    elevation: Math.min(24, Math.max(2, Math.round(height / 2))),
  };
}

/** Deterministic speed-line field used by splash and panel transitions. */
export function speedLines(count = 18, seed = 0) {
  return Array.from({ length: count }, (_, i) => ({
    angle: (360 / count) * i + ((i + seed) % 3) * 1.8,
    length: 90 + ((i * 37 + seed * 19) % 130),
    width: i % 4 === 0 ? 3 : i % 3 === 0 ? 2 : 1,
    opacity: i % 5 === 0 ? 0.8 : i % 2 === 0 ? 0.45 : 0.26,
  }));
}

/** The three accent colours used by the theme, in priority order. */
export function themeAccents(themeColors: { primary: string; secondary: string; accent: string }) {
  return [themeColors.primary, themeColors.accent, themeColors.secondary].filter(Boolean) as string[];
}

/** Back-compat accent picker used by some screens. */
export function auraTint(a = 1, b = 0) {
  const palette = [neon.violet, neon.blue, neon.magenta, neon.cyan, neon.amber, neon.green, neon.indigo, neon.rose];
  const idx = Math.abs((a + b) % palette.length);
  return palette[idx];
}

export { colors, spacing, borderRadius };
