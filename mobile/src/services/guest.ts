import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Device-local Guest ID.
 *
 * The app is fully usable without a server account: browsing, schedules,
 * games and discovery are public. When sign-in is unavailable, a guest gets a
 * stable little identity on this device so the app still feels personal.
 *
 * This is NOT a session and never unlocks account-only features. It is only an
 * owner hint for local UI (name, avatar, "member since") and is kept in plain
 * AsyncStorage because it contains no credentials.
 */
export interface GuestProfile {
  /** Stable local id, e.g. "guest-zv-4f8k2a". */
  id: string;
  /** Friendly display name, e.g. "Guest Kitsune 4821". */
  username: string;
  /** Short shareable code shown on the profile, e.g. "ZV-G-4821". */
  code: string;
  /** ISO date the guest was created on this device. */
  createdAt: string;
  /** Emoji avatar chosen once per guest. */
  emoji: string;
  /** Accent tint paired with the emoji. */
  tint: string;
}

const GUEST_KEY = 'zyni_guest_profile_v1';

const CREATURES = [
  'Kitsune',
  'Sakura',
  'Ronin',
  'Neko',
  'Senpai',
  'Mecha',
  'Shonen',
  'Isekai',
  'Tsundere',
  'Kaiju',
  'Tengu',
  'Yokai',
  'Oni',
  'Shinobi',
  'Mangaka',
  'Otaku',
];

const AVATARS = [
  { emoji: '🦊', tint: '#FF8A5B' },
  { emoji: '🌸', tint: '#FF7FB0' },
  { emoji: '🗡️', tint: '#6EA8FF' },
  { emoji: '🐱', tint: '#FFBF69' },
  { emoji: '🤖', tint: '#7C6CFF' },
  { emoji: '👾', tint: '#5ED6A3' },
  { emoji: '🐉', tint: '#35C7FF' },
  { emoji: '🎴', tint: '#FF5FA2' },
  { emoji: '🌙', tint: '#8B7CFF' },
  { emoji: '⭐', tint: '#FFCF5C' },
];

function randomInt(max: number): number {
  return Math.floor(Math.random() * max);
}

function buildGuest(): GuestProfile {
  const avatar = AVATARS[randomInt(AVATARS.length)];
  const creature = CREATURES[randomInt(CREATURES.length)];
  const number = 1000 + randomInt(9000);
  const suffix = Math.random().toString(36).slice(2, 8);
  return {
    id: `guest-zv-${suffix}`,
    username: `Guest ${creature} ${number}`,
    code: `ZV-G-${number}`,
    createdAt: new Date().toISOString(),
    emoji: avatar.emoji,
    tint: avatar.tint,
  };
}

function isGuest(value: any): value is GuestProfile {
  return (
    !!value &&
    typeof value.id === 'string' &&
    typeof value.username === 'string' &&
    typeof value.code === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.emoji === 'string' &&
    typeof value.tint === 'string'
  );
}

/** Read the saved guest, if one exists. Never throws. */
export async function getGuestProfile(): Promise<GuestProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(GUEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isGuest(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Create (or reuse) the device guest identity. */
export async function createGuestProfile(): Promise<GuestProfile> {
  const existing = await getGuestProfile();
  if (existing) return existing;
  const guest = buildGuest();
  try {
    await AsyncStorage.setItem(GUEST_KEY, JSON.stringify(guest));
  } catch {
    // Storage may be unavailable; the in-memory identity still works this run.
  }
  return guest;
}

/** Update guest display name / emoji on this device. */
export async function updateGuestProfile(
  patch: Partial<Pick<GuestProfile, 'username' | 'emoji'>>
): Promise<GuestProfile | null> {
  const current = await getGuestProfile();
  if (!current) return null;
  const name = typeof patch.username === 'string' ? patch.username.trim().slice(0, 24) : '';
  const next: GuestProfile = {
    ...current,
    username: name || current.username,
    emoji: typeof patch.emoji === 'string' && patch.emoji ? patch.emoji : current.emoji,
  };
  try {
    await AsyncStorage.setItem(GUEST_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

/** Forget the guest identity on this device. */
export async function clearGuestProfile(): Promise<void> {
  try {
    await AsyncStorage.removeItem(GUEST_KEY);
  } catch {
    /* ignore */
  }
}

export function guestHandle(guest: GuestProfile | null): string {
  return guest ? `@${guest.username.replace(/\s+/g, '').toLowerCase()}` : '@guest';
}
