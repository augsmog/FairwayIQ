# CLAUDE.md — FairwayIQ

## Build & Run
- `cd app && npm start` — start Expo dev server
- `cd server && npm run dev` — start backend dev server (port 3001)
- `cd server && npm run typecheck` — TypeScript check
- `cd server && npm test` — run backend tests

## Code Style
- TypeScript strict mode, ESM modules only
- Feature-based folder structure (not file-type-based)
- Biome for lint/format (run from project root)
- Maximum file length: 300 lines. Decompose if exceeded.
- Maximum function length: 50 lines. Extract helpers if exceeded.

## Architecture
- **Monorepo:** `app/` (React Native/Expo), `server/` (Node/Express), `packages/shared-types/`
- **Context Object** is the central data structure — rebuilt every 2 seconds from 7 layers during a round
- **Offline-first:** SQLite is source of truth on device. Server is sync destination.
- **State:** Zustand stores in `app/src/shared/store/`
- **Maps:** MapLibre GL Native with offline tile support
- **AI:** Claude API (Haiku) via server proxy at `/api/chat`

## Module Boundary Rules
- Each feature lives in `src/features/{name}/` with its own types, components, and logic
- Features export ONLY through `index.ts`. No importing another feature's internals.
- Cross-feature communication goes through `shared/types/`, `shared/store/`, or `shared/utils/`
- If implementing Feature A requires changing Feature B's internals, STOP and refactor the boundary first

## Database Rules
- NEVER modify schema directly. Always create a numbered migration file.
- SQLite migrations in `app/src/shared/db/migrations/`
- PostgreSQL migrations via Drizzle in `server/src/shared/db/migrations/`
- EVERY migration must be reversible (include both up and down).

## Environment Variables
- `.env` files are NEVER committed. `.env.example` IS committed.
- All secrets in env vars, never in code.

## Key Files
- `packages/shared-types/context.ts` — The Context Object type definition
- `app/src/shared/store/context-store.ts` — 2-second context rebuild loop
- `app/src/shared/utils/geo.ts` — Haversine, polygon intersection, distance calcs
- `PRD-FairwayIQ-v2.md` — Full product spec (refer to specific sections)

@docs/ARCHITECTURE.md
