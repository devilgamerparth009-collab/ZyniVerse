import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * One subscription for the whole app. Earlier every PressableScale/FadeInView
 * opened its own native listener (hundreds on a single screen), which cost more
 * than the animations themselves on low-end devices.
 */
let cachedReduceMotion = false;
let listenerCount = 0;
const listeners = new Set<() => void>();

function publish(value?: boolean) {
  const next = !!value;
  if (next === cachedReduceMotion) return;
  cachedReduceMotion = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listenerCount === 0) {
    listenerCount = 1;
    AccessibilityInfo.isReduceMotionEnabled?.().then(publish).catch(() => publish(false));
    AccessibilityInfo.addEventListener?.('reduceMotionChanged', publish);
  }
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return cachedReduceMotion;
}

function getServerSnapshot() {
  return false;
}

/** Tracks the OS "reduce motion" setting without per-component native work. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
