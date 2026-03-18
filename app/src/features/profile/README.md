# Profile Feature

Player profile and bag setup management.

## Overview

Handles player identity, handicap tracking, and club bag configuration.
Provides quick-start bag templates based on handicap range so new users
can get going immediately. All data persists to the local SQLite database.

## Public API

| Export              | Description                                  |
| ------------------- | -------------------------------------------- |
| `PlayerProfile`     | Core profile type                            |
| `ClubBag`           | Player's club bag configuration              |
| `createProfile`     | Create a new player profile                  |
| `updateProfile`     | Update an existing profile                   |
| `getBagTemplate`    | Return a quick-start bag template by handicap|
| `getProfile`        | Retrieve the current player profile          |

## Dependencies

None — this is a leaf feature with no cross-feature imports.
Uses only `shared/db` for persistence and `shared/types` for common types.
