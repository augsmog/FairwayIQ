# AI Caddy Feature

AI caddy chat interface with offline fallback.

## Overview

Sends current shot context to the server for AI-powered advice and
displays responses in a chat UI. When offline, falls back to a
structured recommendation card built from the local club-rec engine
output. Maintains conversation history per round.

## Public API

| Export                  | Description                                |
| ----------------------- | ------------------------------------------ |
| `CaddyMessage`          | Chat message type (user or caddy)          |
| `CaddyResponse`         | Server response or offline fallback        |
| `askCaddy`              | Send context to AI and get advice          |
| `getOfflineFallback`    | Build structured card from club-rec output |
| `AiCaddyChat`           | Chat UI component (React Native)           |

## Dependencies

- `shared/store/context-store` — current shot context snapshot
- `club-rec` — offline fallback uses `recommendClub` output
