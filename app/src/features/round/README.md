# Round Feature

Round lifecycle management and context orchestration.

## Overview

Manages the full round lifecycle: start, pause, resume, and complete.
Auto-detects the current hole from GPS position. Orchestrates the
context rebuild loop that feeds fresh data (position, distances, lie,
weather, club recommendation) into the shared context store for
consumption by all other features.

## Public API

| Export              | Description                                  |
| ------------------- | -------------------------------------------- |
| `Round`             | Round state type                             |
| `RoundStatus`       | Lifecycle status enum                        |
| `startRound`        | Begin a new round on a course                |
| `pauseRound`        | Pause the active round                       |
| `resumeRound`       | Resume a paused round                        |
| `completeRound`     | Finalize and persist the round               |
| `detectCurrentHole` | Auto-detect hole from GPS                    |
| `rebuildContext`     | Run the context rebuild loop once            |

## Dependencies

- `shared/store/context-store` — writes the assembled context snapshot
- All other features indirectly (reads their outputs during context rebuild)
