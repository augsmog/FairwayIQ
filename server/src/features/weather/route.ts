/**
 * Weather Proxy — GET /api/weather
 * Proxies to Open-Meteo API (free, no auth required).
 * Caches responses server-side for 15 minutes.
 */

import { Router } from 'express';

const router = Router();

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

router.get('/', async (req, res) => {
  try {
    const { lat, lon } = req.query;

    if (!lat || !lon) {
      res.status(400).json({ error: 'Missing lat or lon query parameters' });
      return;
    }

    const cacheKey = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`;
    const cached = cache.get(cacheKey);

    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    // Open-Meteo API — free, no auth, 10K calls/day
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(lat));
    url.searchParams.set('longitude', String(lon));
    url.searchParams.set('hourly', 'temperature_2m,wind_speed_10m,wind_direction_10m,precipitation_probability');
    url.searchParams.set('temperature_unit', 'fahrenheit');
    url.searchParams.set('wind_speed_unit', 'mph');
    url.searchParams.set('forecast_hours', '6');

    const response = await fetch(url.toString());

    if (!response.ok) {
      throw new Error(`Open-Meteo API returned ${response.status}`);
    }

    const data = await response.json();

    // Transform to our format
    const hourly = data.hourly;
    const forecast = (hourly.time as string[]).map((time: string, i: number) => ({
      time,
      temperature_f: hourly.temperature_2m[i],
      wind_speed_mph: hourly.wind_speed_10m[i],
      wind_direction_degrees: hourly.wind_direction_10m[i],
      precipitation_chance: hourly.precipitation_probability[i],
    }));

    const result = {
      forecast,
      fetched_at: new Date().toISOString(),
    };

    // Cache the response
    cache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    res.json(result);
  } catch (error) {
    console.error('Weather API error:', error);
    res.status(500).json({ error: 'Weather data unavailable' });
  }
});

export default router;
