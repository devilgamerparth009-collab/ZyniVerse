import { Linking } from 'react-native';
import { navigationRef } from '../navigation/navigationRef';
import type { RootStackParamList, TabParamList } from '../navigation/types';
import { SAFE_WEB_ORIGIN, safeWebUrl } from '../utils/safeLinks';

/**
 * App links use the custom scheme the APK already declares. Every parsed link
 * maps to a screen that exists in this build; anything else falls back to the
 * ZyniVerse website instead of guessing a destination.
 */
export const APP_SCHEME = 'zyniverse';

type RouteName = keyof RootStackParamList | keyof TabParamList;

export type DeepLinkTarget = {
  name: RouteName;
  params?: Record<string, unknown>;
  tab?: boolean;
};

const CUSTOM_SCHEMES = new Set([
  APP_SCHEME,
  'app.zyverse.mobile',
  'app.zyniverse.mobile',
]);

function cleanPath(path: string): string {
  return (path.replace(/\/+$/, '') || '/').toLowerCase();
}

function routeForPath(rawPath: string, params: URLSearchParams): DeepLinkTarget | null {
  const path = cleanPath(rawPath);
  const match = (pattern: RegExp) => path.match(pattern);
  let found: RegExpMatchArray | null;

  if ((found = match(/^\/anime\/(\d+)$/))) {
    return { name: 'AnimeDetail', params: { id: Number(found[1]) } };
  }
  if (/^\/(community|communities|clubs)(?:\/[^/]+)?$/.test(path)) {
    return { name: 'CommunityHub' };
  }
  if ((found = match(/^\/(?:thread|threads|forum\/thread|forum\/threads)\/([a-z0-9_-]+)$/))) {
    return { name: 'ThreadDetail', params: { id: found[1] } };
  }
  if ((found = match(/^\/(?:user|u|profile)\/([a-z0-9_.-]+)$/))) {
    return { name: 'UserProfile', params: { username: found[1] } };
  }
  if (/^\/channels\/?$/.test(path)) return { name: 'Channels' };
  if ((found = match(/^\/channels\/([a-z0-9_-]+)$/))) {
    return { name: 'ChannelDetail', params: { slug: found[1] } };
  }
  if ((found = match(/^\/(?:tournament|tournaments)\/([a-z0-9_-]+)$/))) {
    return { name: 'TournamentDetail', params: { id: found[1], title: 'Tournament' } };
  }
  if ((found = match(/^\/chat\/([a-z0-9_-]+)$/))) {
    return { name: 'Chat', params: { conversationId: found[1] } };
  }
  if (/^\/feed$/.test(path)) return { name: 'Feed' };
  if (/^\/import(?:\/list)?$/.test(path)) return { name: 'ImportList' };
  if (/^\/tracker$/.test(path)) return { name: 'Tracker' };
  if (/^\/settings$/.test(path)) return { name: 'Settings' };
  if (/^\/notifications$/.test(path)) return { name: 'Notifications' };
  if (/^\/stories?$/.test(path)) return { name: 'Stories' };
  if ((found = match(/^\/(?:watch-party|watchparty)\/([a-z0-9_-]+)$/))) {
    return { name: 'WatchPartyRoom', params: { id: found[1] } };
  }
  if (/^\/(?:watch-party|watchparty)$/.test(path)) return { name: 'WatchParty' };
  if (/^\/manga(?:\/.*)?$/.test(path)) return { name: 'Manga' };
  if (/^\/dubbed$/.test(path)) return { name: 'Dubbed' };
  if (/^\/dub-schedule(?:\/.*)?$/.test(path)) {
    return { name: 'HindiDub', params: { tab: 'schedule' } };
  }
  if (/^\/(?:dub|dubs|hindi-dub|indian-dubs)(?:\/.*)?$/.test(path)) {
    return { name: 'HindiDub', params: { tab: 'all' } };
  }
  if (/^\/search$/.test(path)) {
    const search = params.get('q') || params.get('search') || params.get('query') || undefined;
    return { name: 'Browse', params: search ? { search } : { mode: 'trending', title: 'Browse' } };
  }
  if (/^\/(?:home)?$/.test(path)) return { name: 'Home', tab: true };
  if (/^\/(?:forum)$/.test(path)) return { name: 'Forum', tab: true };
  if (/^\/schedule$/.test(path)) return { name: 'Schedule', tab: true };
  if (/^\/profile$/.test(path)) return { name: 'Profile', tab: true };

  return null;
}

/** Convert a native or https app link into a real in-app destination. */
export function parseDeepLinkUrl(url?: string | null): DeepLinkTarget | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (CUSTOM_SCHEMES.has(parsed.protocol.replace(/:$/, ''))) {
      const raw = `${parsed.host ? `/${parsed.host}` : ''}${parsed.pathname}`;
      return routeForPath(raw || '/', parsed.searchParams);
    }
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'zyverse.in' || parsed.hostname === 'www.zyverse.in')
    ) {
      const path = parsed.pathname.startsWith('/app')
        ? parsed.pathname.slice('/app'.length) || '/'
        : parsed.pathname;
      return routeForPath(path, parsed.searchParams);
    }
  } catch {
    // Malformed links fall through to the website.
  }
  return null;
}

function pathFromUrl(url: string): string {
  try {
    const parsed = new URL(url, SAFE_WEB_ORIGIN);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return '/';
  }
}

export function buildAppUrl(path = ''): string {
  const clean = path.replace(/^\/+/, '').replace(/\/+$/, '');
  return clean ? `${APP_SCHEME}://${clean}` : `${APP_SCHEME}://`;
}

/** Open a native route; callers pair this with a website fallback when needed. */
export async function openAppLink(path = ''): Promise<void> {
  try {
    await Linking.openURL(buildAppUrl(path));
  } catch {
    /* App not installed — caller decides on the web fallback. */
  }
}

export function navigateToDeepLink(target: DeepLinkTarget): void {
  if (!navigationRef.isReady()) return;
  try {
    if (target.tab) {
      navigationRef.navigate('MainTabs', {
        screen: target.name,
        params: target.params,
      } as any);
    } else {
      navigationRef.navigate(target.name as any, target.params as any);
    }
  } catch {
    // A route can disappear between parsing and navigation; ignore it.
  }
}

let splashComplete = false;
let pendingTarget: DeepLinkTarget | null = null;

export function markSplashComplete(): void {
  splashComplete = true;
}

export function flushPendingDeepLink(): void {
  const target = pendingTarget;
  pendingTarget = null;
  if (target) navigateToDeepLink(target);
}

/**
 * Cold-start links arrive before the splash has replaced itself. Hold them
 * until the main tabs are mounted, then navigate once. Unknown links go to the
 * website so the user never lands on a blank screen.
 */
export function handleIncomingDeepLink(url?: string | null): void {
  const target = parseDeepLinkUrl(url);
  if (!target) {
    Linking.openURL(safeWebUrl(pathFromUrl(url || ''), '/')).catch(() => {});
    return;
  }
  if (splashComplete && navigationRef.isReady()) navigateToDeepLink(target);
  else pendingTarget = target;
}

export async function readInitialDeepLink(): Promise<string | null> {
  try {
    return await Linking.getInitialURL();
  } catch {
    return null;
  }
}

export function subscribeToDeepLinks(handler: (url: string) => void): () => void {
  const subscription = Linking.addEventListener('url', ({ url }) => handler(url));
  return () => subscription.remove();
}
