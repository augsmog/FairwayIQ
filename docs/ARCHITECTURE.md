# FairwayIQ Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────┐
│                  React Native App (Expo)                 │
│                                                          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐  │
│  │ Profile   │ │Rangefinder│ │ AI Caddy │ │  Scoring  │  │
│  │ & Bag     │ │ & Map     │ │  Chat    │ │ (ScoreSnap│  │
│  └─────┬────┘ └─────┬────┘ └────┬─────┘ └─────┬─────┘  │
│        │             │           │              │         │
│  ┌─────┴─────────────┴───────────┴──────────────┴─────┐  │
│  │            Context Store (Zustand)                  │  │
│  │     Rebuilds 7-layer context every 2 seconds        │  │
│  └──────────────────────┬──────────────────────────────┘  │
│                         │                                  │
│  ┌──────────────────────┴──────────────────────────────┐  │
│  │              SQLite (expo-sqlite)                    │  │
│  │    Player profile, courses, rounds, chat, weather   │  │
│  └─────────────────────────────────────────────────────┘  │
└─────────────────────────────┬───────────────────────────┘
                              │ (when connected)
                              ▼
┌─────────────────────────────────────────────────────────┐
│               Node.js + Express Backend                  │
│                                                          │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐  │
│  │ Courses  │ │ AI Proxy │ │ Weather  │ │   Sync    │  │
│  │ Pipeline │ │(Claude)  │ │  Proxy   │ │  Engine   │  │
│  └─────┬────┘ └─────┬────┘ └────┬─────┘ └─────┬─────┘  │
│        │             │           │              │         │
│  ┌─────┴─────────────┴───────────┴──────────────┴─────┐  │
│  │        Supabase (PostgreSQL + PostGIS)              │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │           Cloudflare R2 CDN                        │  │
│  │     Course packages + satellite tile cache         │  │
│  └────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## The 7-Layer Context Object

Every 2 seconds during an active round, the context store rebuilds:

| Layer | Source | Offline? | What It Provides |
|-------|--------|----------|------------------|
| 1. GPS | Device location | Yes | Player lat/lon, accuracy |
| 2. Course Data | Cached package in SQLite | Yes | Hole layout, hazards, green coords |
| 3. Lie Detection | GPS + cached OSM polygons | Yes | fairway/rough/bunker/green/unknown |
| 4. Weather | Cached forecast | Yes (stale) | Wind speed/dir, temp, precip |
| 5. Player Profile | SQLite | Yes | Bag distances, handicap, preferences |
| 6. Club Rec | On-device engine | Yes | Recommended club + reasoning |
| 7. AI Chat | Claude API via server | **No** | Conversational advice |

## Data Flow: AI Caddy Chat

1. Player taps "Ask Caddy" and types question
2. App snapshots current context object
3. Request sent to `POST /api/chat` with context + question + history
4. Server assembles system prompt from context (PRD 4.1)
5. Server calls Claude Haiku, streams response back
6. If offline: app shows structured fallback from Layer 6 (club rec + reasoning)

## Offline-First Architecture

- SQLite is the source of truth on device during a round
- Course packages downloaded before round start
- Satellite tiles cached locally per course
- Weather cached at round start, refreshed every 15min when connected
- Round data synced to server post-round when connected
- ONLY AI chat requires connectivity

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Mobile | React Native + Expo SDK 55 |
| Maps | MapLibre GL Native |
| State | Zustand |
| Local DB | SQLite (expo-sqlite) |
| Backend | Node.js + Express |
| Server DB | Supabase (PostgreSQL + PostGIS) |
| ORM | Drizzle |
| AI | Claude API (Haiku) |
| CDN | Cloudflare R2 |
