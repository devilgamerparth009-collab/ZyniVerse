import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  clearGuestProfile,
  createGuestProfile,
  getGuestProfile,
  GuestProfile,
} from '../services/guest';

/**
 * Guest identity for screens that want to greet or show a local user while the
 * real session is unavailable. Re-reads on focus so starting/clearing a guest
 * in the Login or Profile screen updates every mounted surface.
 */
export function useGuest() {
  const [checking, setChecking] = useState(true);
  const [guest, setGuest] = useState<GuestProfile | null>(null);

  const refresh = useCallback(async () => {
    const profile = await getGuestProfile();
    setGuest(profile);
    setChecking(false);
    return profile;
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const start = useCallback(async () => {
    const profile = await createGuestProfile();
    setGuest(profile);
    setChecking(false);
    return profile;
  }, []);

  const clear = useCallback(async () => {
    await clearGuestProfile();
    setGuest(null);
  }, []);

  return { checking, guest, refresh, start, clear };
}
