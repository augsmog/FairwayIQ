# AGENTS.md — FairwayIQ

## Read This First
1. CLAUDE.md — project rules and conventions
2. docs/ARCHITECTURE.md — system architecture and data flow
3. PRD-FairwayIQ-v2.md — full product specification
4. packages/shared-types/ — all TypeScript type definitions

## Core Engineering Rules
1. Keep changes targeted and production-safe
2. Update tests when behavior changes
3. Run full verification before claiming done:
   `cd server && npm run typecheck && npm test`
4. Preserve existing behavior unless the task explicitly requires change
5. Avoid monolithic files — decompose from day one
6. Every external API call MUST use retry with exponential backoff

## Definition of Done
- Behavior matches PRD spec
- Typecheck and tests pass
- Types synced across shared-types, app, and server
- Feature README.md updated if behavior or API changed
- No imports from another feature's internals (only through index.ts)

## Offline-First Mandate
- IMPORTANT: Every feature must work offline unless explicitly marked as online-only
- The ONLY online-only feature is AI caddy chat (Layer 7)
- All distance, lie detection, club recommendation, scoring, and weather (cached) features work offline
- Test every feature with airplane mode before marking complete
