/**
 * Weather Feature — public API
 *
 * Weather display and wind indicator with offline caching.
 */

// ── Types ──────────────────────────────────────────────

export interface WindInfo {
  speedMph: number;
  directionDeg: number; // meteorological: 0 = from N, 90 = from E
  gustMph?: number;
}

export interface WeatherData {
  temperatureF: number;
  humidity: number; // 0-100
  wind: WindInfo;
  condition: string; // e.g. 'sunny', 'cloudy', 'rain'
  fetchedAt: number; // unix timestamp
  // TODO: add pressure, dew point, visibility
}

// ── Functions ──────────────────────────────────────────

/**
 * Fetch current weather for a GPS location from the server.
 * TODO: Implement API call + SQLite cache write
 */
export async function fetchWeather(
  _lat: number,
  _lng: number,
): Promise<WeatherData> {
  throw new Error('Not implemented');
}

/**
 * Retrieve last-known weather from SQLite cache.
 * TODO: Implement SQLite read, return null if no cached data
 */
export async function getCachedWeather(
  _lat: number,
  _lng: number,
): Promise<WeatherData | null> {
  throw new Error('Not implemented');
}

/**
 * Wind direction indicator UI component.
 * TODO: Implement as React Native component (rotating arrow)
 */
export const WindIndicator = null as unknown;
// TODO: export actual React component
