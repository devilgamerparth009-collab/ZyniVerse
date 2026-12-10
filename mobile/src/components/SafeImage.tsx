import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { imageCandidates } from '../lib/avatar-src';
import { useTheme } from '../hooks/useTheme';
import {
  AniListRateLimitError,
  directMediaByTitle,
} from '../services/anilistDirect';
import { dubFormat, dubTitleKey } from '../utils/dub-title';
import ImageWithFallback from './ImageWithFallback';

type ResizeMode = 'cover' | 'contain' | 'stretch' | 'repeat' | 'center';

interface Props {
  /** Raw artwork URL. Direct URL is tried first, cached proxy second. */
  uri?: string | null;
  /** Already-resolved official cover, used when the original hotlink is dead. */
  fallbackUri?: string | null;
  /** Applies to the outer box (width, height, radius, borders, absolute fill). */
  style?: StyleProp<ViewStyle>;
  /** Extra styles for the inner image only. */
  imageStyle?: StyleProp<ImageStyle>;
  /** Short caption shown under the brand mark when artwork cannot load. */
  fallbackLabel?: string | null;
  /** Title used for a strict cover lookup after every image candidate fails. */
  lookupTitle?: string | null;
  /** Movie rows get AniList's MOVIE format filter so a series cover is not used. */
  lookupFormat?: string | null;
  resizeMode?: ResizeMode;
  blurRadius?: number;
  accessibilityLabel?: string;
}

interface CoverCacheEntry {
  v: string | null;
  t: number;
}

const TITLE_COVER_CACHE = new Map<string, CoverCacheEntry>();
const COVER_TTL_MS = 12 * 60 * 60 * 1000;
const COVER_NEGATIVE_TTL_MS = 2 * 60 * 1000;

function titleKey(title: string, format?: string | null): string {
  const key = dubTitleKey(title);
  return format ? `${key}_${format}` : key;
}

function coverFromMedia(media: any): string | null {
  return media?.coverImage?.extraLarge || media?.coverImage?.large || media?.coverImage?.medium || null;
}

function cachedCover(key: string): string | null | undefined {
  const entry = TITLE_COVER_CACHE.get(key);
  if (!entry) return undefined;
  const ttl = entry.v ? COVER_TTL_MS : COVER_NEGATIVE_TTL_MS;
  if (Date.now() - entry.t > ttl) {
    TITLE_COVER_CACHE.delete(key);
    return undefined;
  }
  return entry.v;
}

/** Artwork wrapper that can never leave a blank hole in the UI. */
export default function SafeImage({
  uri,
  fallbackUri,
  style,
  imageStyle,
  fallbackLabel,
  lookupTitle,
  lookupFormat,
  resizeMode = 'cover',
  blurRadius,
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const [lookupDone, setLookupDone] = useState(false);
  const [retrySources, setRetrySources] = useState<string[] | null>(null);

  const sources = useMemo(
    () => retrySources || imageCandidates(uri, fallbackUri),
    [retrySources, uri, fallbackUri]
  );

  useEffect(() => {
    setFailed(false);
    setLookupDone(false);
    setRetrySources(null);
  }, [uri, fallbackUri, lookupTitle, lookupFormat]);

  const label = fallbackLabel?.trim() || 'ZyniVerse';

  const handleGiveUp = () => {
    const title = (lookupTitle ?? fallbackLabel ?? '').trim();
    const format = dubFormat(lookupFormat);
    const key = titleKey(title, format);
    if (title && key && key !== 'zyniverse' && !lookupDone) {
      setLookupDone(true);
      const applyCover = (cover: string | null) => {
        TITLE_COVER_CACHE.set(key, { v: cover, t: Date.now() });
        if (cover) setRetrySources(imageCandidates(cover));
        else setFailed(true);
      };
      const remembered = cachedCover(key);
      if (remembered !== undefined) {
        applyCover(remembered);
      } else {
        directMediaByTitle(title, { format })
          .then((media) => applyCover(coverFromMedia(media)))
          .catch((error: unknown) => {
            // A throttle is temporary. Show the branded tile now, but do not
            // poison the cache so the next visit can retry the real lookup.
            if (error instanceof AniListRateLimitError) {
              setFailed(true);
              return;
            }
            applyCover(null);
          });
      }
      return;
    }
    setFailed(true);
  };

  return (
    <View style={[styles.root, style]} accessibilityLabel={accessibilityLabel || label}>
      <View style={[styles.fallback, { backgroundColor: colors.surface }]}>
        <View style={[styles.orb, { borderColor: `${colors.primary}66` }]}>
          <Text style={[styles.brand, { color: colors.primary }]}>Z</Text>
        </View>
        <Text style={[styles.fallbackText, { color: colors.textMuted }]} numberOfLines={2}>
          {label}
        </Text>
      </View>

      {!failed && sources.length > 0 ? (
        <ImageWithFallback
          sources={sources}
          style={[StyleSheet.absoluteFillObject, imageStyle]}
          resizeMode={resizeMode}
          blurRadius={blurRadius}
          onGiveUp={handleGiveUp}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    overflow: 'hidden',
  },
  fallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    gap: 6,
  },
  orb: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(124,108,255,0.10)',
  },
  brand: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -1,
  },
  fallbackText: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 14,
  },
});
