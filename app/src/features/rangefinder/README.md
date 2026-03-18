# Rangefinder Feature

GPS distances and map view for on-course navigation.

## Overview

Provides real-time distances to front, center, and back of the green
using the player's GPS position. Renders a MapLibre-based map view
with course overlays. Detects the player's lie (fairway, rough, bunker,
etc.) from OSM polygon data.

## Public API

| Export              | Description                                  |
| ------------------- | -------------------------------------------- |
| `GreenDistances`    | Distance measurements to green               |
| `LieType`           | Detected lie classification                  |
| `getGreenDistances` | Calculate distances from current position     |
| `detectLie`         | Determine lie type from GPS + OSM polygons   |
| `RangefinderMap`    | MapLibre map component (React Native)        |

## Dependencies

- `shared/utils/geo` — haversine distance, coordinate transforms
- `shared/store/context-store` — current GPS position, active hole
- `course` — hole layouts and green geometry
