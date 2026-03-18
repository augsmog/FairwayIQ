# Club Recommendation Feature

On-device club recommendation engine.

## Overview

Pure computation module that recommends the best club for a given shot.
Factors in distance to target, elevation change, lie type, wind speed
and direction, and the player's bag (with per-club average distances).
Runs entirely offline with no network dependency.

## Public API

| Export                | Description                                  |
| --------------------- | -------------------------------------------- |
| `ClubRecommendation`  | Recommendation result with confidence        |
| `ShotContext`         | All inputs needed for a recommendation       |
| `recommendClub`       | Main recommendation function                 |
| `computePlayingDistance` | Adjust distance for wind + elevation      |

## Dependencies

- `shared/types` — `ShotContext`, `PlayerProfile` types
- Consumes data from `profile` (bag) and `rangefinder` (distances, lie)
  but does not import those features directly — data is passed in.
