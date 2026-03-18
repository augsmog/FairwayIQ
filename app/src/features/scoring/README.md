# Scoring Feature

Scorecard entry and game calculators (ScoreSnap port).

## Overview

Full scorecard management including stroke-by-stroke entry, multiple
game format calculators (stroke play, Stableford, skins), and a
contest system for group play. Ported from the original ScoreSnap
codebase.

## Public API

| Export                | Description                                  |
| --------------------- | -------------------------------------------- |
| `Scorecard`           | Full scorecard type                          |
| `HoleScore`           | Per-hole score entry                         |
| `GameFormat`          | Supported game format enum                   |
| `createScorecard`     | Initialize a new scorecard for a round       |
| `recordHoleScore`     | Record score for a single hole               |
| `calculateStrokePlay` | Compute stroke play totals                   |
| `calculateStableford` | Compute Stableford points                    |
| `calculateSkins`      | Compute skins results                        |

## Dependencies

- `shared/types/scoring` — shared scoring type definitions
