import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

/**
 * The app is not on the Play Store, so the review ask goes to the Uptodown
 * listing the user already published. Nothing is posted or sent by the app —
 * the button only opens the listing in the browser.
 */
export const UPTODOWN_REVIEW_URL = 'https://zyniverse.en.uptodown.com/android';
export const APP_DOWNLOAD_URL = UPTODOWN_REVIEW_URL;

/** Remembered only when the user taps Rate / Already reviewed. */
const DONE_KEY = 'zt_review_prompt_done';

/** Real foreground time before the first ask in an app open. */
const PROMPT_DELAY_MS = 60 * 1000;

export type ReviewMoment =
  | 'list'
  | 'progress'
  | 'rate'
  | 'community'
  | 'hot-take'
  | 'import'
  | 'time';

const MOMENT_COPY: Record<ReviewMoment, string> = {
  list: 'adding a show to your list',
  progress: 'tracking an episode',
  rate: 'rating an anime',
  community: 'joining a community',
  'hot-take': 'posting a hot take',
  import: 'importing your list',
  time: 'spending a little time in ZyniVerse',
};

export type ReviewPromptPayload = {
  moment: ReviewMoment;
  message: string;
};

type Listener = (payload: ReviewPromptPayload) => void;
let listener: Listener | null = null;
let queued: ReviewPromptPayload | null = null;

let promptedThisSession = false;
let promptInFlight = false;
let accumulatedForegroundMs = 0;
let foregroundSince: number | null = null;
let sessionTimer: ReturnType<typeof setTimeout> | null = null;
let appStateSubscription: { remove(): void } | null = null;

export function subscribeReviewPrompt(next: Listener): () => void {
  listener = next;
  if (queued) {
    const pending = queued;
    queued = null;
    next(pending);
  }
  return () => {
    if (listener === next) listener = null;
  };
}

async function hasReviewedAlready(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(DONE_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markReviewDone(): Promise<void> {
  promptedThisSession = true;
  promptInFlight = false;
  try {
    await AsyncStorage.setItem(DONE_KEY, '1');
  } catch {
    // Optional prompt: storage failure must never block the app.
  }
}

export function dismissReviewForSession(): void {
  promptInFlight = false;
  // promptedThisSession stays true so "Not now" rests for this app open.
}

function clearSessionTimer(): void {
  if (sessionTimer) {
    clearTimeout(sessionTimer);
    sessionTimer = null;
  }
}

async function presentPrompt(moment: ReviewMoment): Promise<void> {
  if (promptedThisSession || promptInFlight) return;
  if (await hasReviewedAlready()) {
    promptedThisSession = true;
    return;
  }

  // Set before showing the prompt so two quick moments cannot stack two asks.
  promptedThisSession = true;
  promptInFlight = true;

  const payload: ReviewPromptPayload = {
    moment,
    message: `Thanks for ${MOMENT_COPY[moment]}. A quick review on Uptodown helps other anime fans find ZyniVerse.`,
  };

  if (listener) listener(payload);
  else queued = payload;
}

function pauseSessionTimer(): void {
  clearSessionTimer();
  if (foregroundSince !== null) {
    accumulatedForegroundMs += Date.now() - foregroundSince;
    foregroundSince = null;
  }
}

function scheduleSessionPrompt(): void {
  clearSessionTimer();
  if (promptedThisSession || foregroundSince === null) return;

  const remaining = Math.max(0, PROMPT_DELAY_MS - accumulatedForegroundMs);
  sessionTimer = setTimeout(() => {
    sessionTimer = null;
    if (foregroundSince !== null) {
      accumulatedForegroundMs += Date.now() - foregroundSince;
      foregroundSince = Date.now();
    }
    void presentPrompt('time');
  }, remaining);
}

function resumeSessionTimer(): void {
  if (foregroundSince !== null) return;
  foregroundSince = Date.now();
  scheduleSessionPrompt();
}

/**
 * One ask per app open, after ~1 minute of real foreground use. Backgrounding
 * pauses the clock; "Not now" only rests for this open. Cold-starting the APK
 * resets it, while Rate / Already reviewed is remembered permanently.
 */
export function startReviewPromptSession(): () => void {
  if (appStateSubscription) return () => {};

  promptedThisSession = false;
  promptInFlight = false;
  accumulatedForegroundMs = 0;
  foregroundSince = null;

  appStateSubscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') resumeSessionTimer();
    else pauseSessionTimer();
  });

  if (AppState.currentState === 'active') resumeSessionTimer();

  return () => {
    pauseSessionTimer();
    appStateSubscription?.remove();
    appStateSubscription = null;
    promptedThisSession = false;
    promptInFlight = false;
    accumulatedForegroundMs = 0;
    foregroundSince = null;
  };
}

export async function maybePromptForReview(moment: ReviewMoment): Promise<void> {
  await presentPrompt(moment);
}
