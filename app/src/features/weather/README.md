# Weather Feature

Weather display and wind indicator.

## Overview

Fetches current weather conditions from the server, displays
temperature, humidity, and a wind speed/direction indicator.
Caches weather data in SQLite so the last-known conditions
are available when offline.

## Public API

| Export              | Description                                  |
| ------------------- | -------------------------------------------- |
| `WeatherData`       | Current weather conditions type              |
| `WindInfo`          | Wind speed and direction                     |
| `fetchWeather`      | Fetch weather for a location from server     |
| `getCachedWeather`  | Retrieve last-known weather from SQLite      |
| `WindIndicator`     | Wind direction UI component                  |

## Dependencies

- `shared/db` — SQLite caching of weather data
