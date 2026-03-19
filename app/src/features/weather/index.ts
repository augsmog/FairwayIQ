/**
 * Weather Feature — public API
 *
 * Weather display and wind indicator with offline caching.
 */

// ── Types ──────────────────────────────────────────────

export interface WindInfo {
  speedMph: number;
  directionDeg: number;
  gustMph?: number;
}

export interface WeatherData {
  temperatureF: number;
  humidity: number;
  wind: WindInfo;
  condition: string;
  fetchedAt: number;
}

// ── In-memory cache ──────────────────────────────────────

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001';
let cachedWeather: WeatherData | null = null;
let cacheKey = '';

/**
 * Fetch current weather for a GPS location from the server.
 * Caches the result in memory keyed by rounded lat/lon.
 */
export async function fetchWeather(lat: number, lng: number): Promise<WeatherData> {
  const key = `${lat.toFixed(2)}_${lng.toFixed(2)}`;

  // Return cache if fresh (< 15 min)
  if (cachedWeather && cacheKey === key && Date.now() - cachedWeather.fetchedAt < 15 * 60 * 1000) {
    return cachedWeather;
  }

  const res = await fetch(`${API_URL}/api/weather?lat=${lat}&lon=${lng}`);
  if (!res.ok) throw new Error(`Weather fetch failed: ${res.status}`);
  const data = await res.json();

  const weather: WeatherData = {
    temperatureF: data.temperature_f ?? data.temperatureF ?? 72,
    humidity: data.humidity ?? 50,
    wind: {
      speedMph: data.wind_speed_mph ?? data.wind?.speedMph ?? 0,
      directionDeg: data.wind_direction_deg ?? data.wind?.directionDeg ?? 0,
      gustMph: data.wind_gust_mph ?? data.wind?.gustMph,
    },
    condition: data.condition ?? 'clear',
    fetchedAt: Date.now(),
  };

  cachedWeather = weather;
  cacheKey = key;
  return weather;
}

/**
 * Retrieve last-known weather from in-memory cache.
 */
export function getCachedWeather(): WeatherData | null {
  return cachedWeather;
}
