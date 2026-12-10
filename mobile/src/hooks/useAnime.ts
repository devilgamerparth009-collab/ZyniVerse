import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../services/api';
import { getScreenCache, setScreenCache } from '../utils/screenCache';
import { Anime } from '../types';

const ANIME_CACHE_TTL = 3 * 60_000;

export function useAnime(id: number) {
  const cacheKey = `anime:${id}:v1`;
  const cached = useRef(getScreenCache<Anime>(cacheKey, ANIME_CACHE_TTL)).current;
  const [data, setData] = useState<Anime | null>(cached ?? null);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<Promise<Anime> | null>(null);

  const fetchData = useCallback(
    async (force = false): Promise<Anime> => {
      if (!force) {
        const hit = getScreenCache<Anime>(cacheKey, ANIME_CACHE_TTL);
        if (hit) {
          setData(hit);
          setLoading(false);
          setError(null);
          return hit;
        }
      }
      if (!force && inFlight.current) return inFlight.current;

      const task = api.anime.get(id);
      inFlight.current = task;
      try {
        const result = await task;
        setData(result);
        setScreenCache(cacheKey, result);
        setError(null);
        return result;
      } catch (e: any) {
        setError(e.message || 'Failed to load anime');
        throw e;
      } finally {
        if (inFlight.current === task) inFlight.current = null;
        setLoading(false);
      }
    },
    [cacheKey, id]
  );

  useEffect(() => {
    void fetchData().catch(() => {});
  }, [fetchData]);

  return { data, loading, error, refetch: () => void fetchData(true).catch(() => {}) };
}
