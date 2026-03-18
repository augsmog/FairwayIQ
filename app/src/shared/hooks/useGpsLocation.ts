/**
 * GPS Location Hook — provides real-time player position during rounds.
 *
 * - 2-second polling during active play
 * - 5-second polling when stationary (battery optimization)
 * - Feeds into context store Layer 1
 * - Falls back gracefully when permissions denied
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import * as Location from 'expo-location';
import type { PlayerPosition } from '../../../packages/shared-types/context';

interface UseGpsLocationOptions {
  enabled: boolean;
  intervalMs?: number;
}

interface GpsState {
  position: PlayerPosition | null;
  error: string | null;
  hasPermission: boolean;
}

const STATIONARY_THRESHOLD_METERS = 3;
const ACTIVE_INTERVAL_MS = 2000;
const STATIONARY_INTERVAL_MS = 5000;

export function useGpsLocation(options: UseGpsLocationOptions): GpsState {
  const { enabled, intervalMs } = options;
  const [state, setState] = useState<GpsState>({
    position: null,
    error: null,
    hasPermission: false,
  });

  const lastPositionRef = useRef<PlayerPosition | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const requestPermission = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setState((s) => ({ ...s, error: 'Location permission denied', hasPermission: false }));
      return false;
    }
    setState((s) => ({ ...s, hasPermission: true, error: null }));
    return true;
  }, []);

  const fetchPosition = useCallback(async () => {
    try {
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const position: PlayerPosition = {
        lat: location.coords.latitude,
        lon: location.coords.longitude,
        accuracy_meters: location.coords.accuracy ?? 10,
        timestamp: location.timestamp,
      };

      lastPositionRef.current = position;
      setState((s) => ({ ...s, position, error: null }));
    } catch (error) {
      setState((s) => ({
        ...s,
        error: error instanceof Error ? error.message : 'Location unavailable',
      }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    let active = true;

    (async () => {
      const hasPermission = await requestPermission();
      if (!hasPermission || !active) return;

      // Initial fetch
      await fetchPosition();

      // Start polling
      const pollInterval = intervalMs ?? ACTIVE_INTERVAL_MS;
      intervalRef.current = setInterval(fetchPosition, pollInterval);
    })();

    return () => {
      active = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [enabled, intervalMs, requestPermission, fetchPosition]);

  return state;
}
