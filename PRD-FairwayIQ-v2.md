# Product Requirements Document: FairwayIQ

**Version:** 2.0
**Date:** March 17, 2026
**Platform:** React Native (iOS + Android)
**Status:** Revised Architecture — GPS Rangefinder + AI Caddy Chat

---

## 1. Vision & Problem Statement

AI caddy apps like Scratch AI have validated real demand — 500+ App Store reviews, 4.8-star rating, users reporting 3-5 stroke improvements. But they have a fundamental flaw: they're blind. The player has to manually input distance, lie, conditions, and club for every shot. The AI has no spatial awareness of the course, which leads to absurd recommendations — hitting 3-wood from heavy rough, aiming over houses, ignoring elevation changes that make a back pin unreachable.

**FairwayIQ** solves this by combining two things no competitor has put together well: a GPS rangefinder that knows where the player is and what they're standing on, and a conversational AI caddy that receives that context automatically. The player never types a distance or describes their lie. The app already knows they're 174 yards out, in the left rough, with a 12mph crosswind and a green that falls off steeply behind the pin. The AI gives advice grounded in physical reality.

### Core Differentiators

1. **Context-aware AI caddy.** GPS position, lie detection (from course polygon data), elevation profile, hazard positions, wind, and the player's full bag profile are all injected into the AI conversation automatically. The player just asks "what should I hit?" and gets advice that accounts for everything.
2. **Offline-first GPS rangefinder.** Distances, club recommendations, and basic course intelligence work with zero connectivity. The AI chat is the premium online feature; the rangefinder is the reliable always-works foundation.
3. **No manual data entry during play.** Scratch AI requires the player to input distance, lie, club, and conditions. We eliminate that friction entirely through GPS + cached course data.

### What We Are NOT Building

- A full social network (no activity feeds or public profiles in v1 — but contest/group play is core)
- A swing analysis tool (no video capture or form coaching)
- A replacement for precision green-reading books (we provide directional slope guidance, not survey-grade contour maps)
- An automatic shot tracker (no hardware sensors; shot tracking is manual and optional)

---

## 2. Target User & Market Validation

**Primary persona:** Recreational golfer, handicap 10-30, plays 1-4 rounds per month, wants to make smarter decisions on the course but doesn't have a caddy.

**Secondary persona:** Low-handicap golfer (0-10) playing an unfamiliar course who wants local knowledge.

### Market Signal

| Signal | Evidence |
|---|---|
| AI caddy demand | Scratch AI: 500+ ratings, 4.8 stars, $25-200/yr pricing |
| GPS rangefinder demand | 18Birdies: 5M+ downloads. SwingU, Hole19, Golfshot: millions each |
| Willingness to pay | 18Birdies Premium: ~$100/yr. Arccos: $155/yr + $250 hardware. Scratch AI: up to $200/yr |
| Competitor weaknesses | Scratch AI: no GPS, manual input, spatially blind. 18Birdies: no conversational AI caddy. Arccos: requires $250 hardware |

### User Stories

| ID | Story | Offline? |
|---|---|---|
| U1 | As a golfer, I want to see my distance to front/center/back of green so I can pick the right club | Yes |
| U2 | As a golfer, I want the app to recommend a club based on my distances, the wind, and the elevation change | Yes |
| U3 | As a golfer, I want to ask the AI caddy "what should I hit here?" and get advice that already knows my position, lie, and conditions | No (AI) |
| U4 | As a golfer, I want the AI to warn me about hazards I might not see (water behind a ridge, false front on the green) | No (AI) |
| U5 | As a golfer, I want to know the general green slope direction before I get there so I can plan my approach | Yes |
| U6 | As a golfer, I want to enter my carry distances and shot shapes per club so the app is personalized to my game | Yes |
| U7 | As a golfer, I want a simple scorecard to track my round | Yes |
| U8 | As a golfer, I want the app to detect that I'm in the rough and adjust its club recommendation accordingly (no 3-wood from thick rough) | Yes |

---

## 3. Architecture: The Context Injection Model

This is the core architectural innovation. Instead of asking the player to describe their situation (Scratch AI's approach), we build a rich context object from sensor and cached data, then inject it into every AI interaction.

### 3.1 The Context Object

Every 2 seconds, the app assembles a context object from on-device data:

```json
{
  "player": {
    "position": {"lat": 36.5683, "lon": -121.9506},
    "handicap": 18,
    "dominant_hand": "right"
  },
  "situation": {
    "hole": 7,
    "par": 4,
    "distance_to_green": {
      "front": 162,
      "center": 174,
      "back": 186
    },
    "elevation_delta_feet": +12,
    "adjusted_distance": 180,
    "lie": "left_rough",
    "lie_source": "osm_polygon_intersection",
    "nearest_hazards": [
      {"type": "bunker", "side": "right_of_green", "distance": 168},
      {"type": "water", "side": "behind_green", "distance": 195}
    ]
  },
  "conditions": {
    "wind_speed_mph": 12,
    "wind_direction": "left_to_right",
    "wind_relative_to_shot": "crosswind_right",
    "temperature_f": 62,
    "precipitation_chance": 0
  },
  "green": {
    "general_slope": "back_to_front",
    "slope_severity": "moderate",
    "notes": "False front rejects shots landing short. Back falls off steeply toward water.",
    "best_miss": "right_of_pin",
    "worst_miss": "long"
  },
  "bag": {
    "recommended_club": "6-iron",
    "recommended_club_carry": 171,
    "reasoning": "174 to center + 12ft uphill = plays 180. 5-iron carries 183 but from rough, expect 8% distance loss = 168 effective. 6-iron carries 171, with rough penalty = 157. Between clubs — 5-iron is safer to clear the false front.",
    "alternatives": [
      {"club": "5-iron", "rationale": "Safer to carry front edge. Risk: may reach back slope and feed toward water."}
    ]
  }
}
```

### 3.2 How Context Is Built (Layer by Layer)

```
Layer 1: GPS (on-device, real-time, offline)
├── Player lat/lon from device GPS
├── Distance to green (Haversine to cached green center coords)
├── Distance to hazards (from cached hazard coords)
└── Updates every 2 seconds

Layer 2: Course Data (cached before round, offline)
├── Hole layout: par, distances, tee positions
├── Green center coordinates + general slope direction
├── Hazard coordinates and types
├── OSM polygons: fairway, rough, bunker, green, water boundaries
└── Elevation profile: tee elevation, green elevation, key waypoints

Layer 3: Lie Detection (on-device computation, offline)
├── Intersect player GPS position with cached OSM polygons
├── Determine: fairway | rough | bunker | green | tee | fringe
├── Confidence level based on GPS accuracy + polygon availability
└── Fallback: "unknown" if no polygon data (player can override)

Layer 4: Weather (cached pre-round, offline with stale data)
├── Wind speed, direction (relative to current shot line)
├── Temperature (affects ball flight ~1 yard per 10°F)
├── Precipitation probability
└── Refreshes every 15 min when connected

Layer 5: Player Profile (on-device, offline)
├── Per-club: carry distance, total distance, shot shape, trajectory, dispersion
├── Handicap
└── Preferences (units, verbosity)

Layer 6: Club Recommendation Engine (on-device computation, offline)
├── Input: adjusted distance + lie + wind + player bag
├── Output: recommended club + reasoning
├── Lie penalties: rough = -8% carry, bunker = -15%, deep rough = -20%
├── Wind adjustments: headwind +1%/mph, tailwind -0.5%/mph
├── Elevation: +1 yard per 3 feet of rise
└── Between-club logic: factor in hazard positions to decide up/down

Layer 7: AI Caddy Chat (ONLINE ONLY — LLM API call)
├── Input: full context object + player's question
├── Output: conversational advice grounded in all context
├── Handles edge cases: behind trees, creative recovery shots,
│   risk/reward decisions, course management strategy
└── Model: Claude API or similar
```

### 3.3 What Works Offline vs. Online

| Feature | Offline | Online |
|---|---|---|
| GPS distances (front/center/back) | Yes | Yes |
| Satellite map with player position | Yes (cached tiles) | Yes |
| Lie detection (fairway/rough/bunker) | Yes (cached polygons) | Yes |
| Club recommendation with reasoning | Yes | Yes |
| Elevation-adjusted distances | Yes (cached elevation) | Yes |
| Wind-adjusted recommendations | Yes (cached forecast) | Yes (live forecast) |
| General green slope direction | Yes (cached) | Yes |
| Scorecard | Yes | Yes |
| **AI caddy chat** | **No** | **Yes** |
| Weather refresh | No | Yes |

The critical insight: **everything except the AI chat works offline.** The AI chat is the premium upsell, and it's the feature that benefits most from connectivity because it handles unpredictable, novel situations. The structured features (distances, club recs, lie detection) are deterministic and work entirely on-device.

### 3.4 Graceful Degradation

When connectivity is lost mid-round:

1. AI chat shows: "I'm offline right now, but here's what I know..." followed by the structured club recommendation and reasoning from Layer 6.
2. All GPS, distance, club rec, and scorecard features continue uninterrupted.
3. Weather data falls back to the pre-round cached forecast (displayed with "as of {time}" label).
4. When connectivity returns, chat resumes with full context.

This means a player on a course with spotty signal gets a seamless rangefinder experience punctuated by AI advice when bars appear. They never feel like the app is broken.

---

## 4. AI Caddy Chat — Detailed Specification

### 4.1 System Prompt Architecture

Every AI chat message includes a system prompt constructed from the context object. The player never sees this — they just ask a question and get an answer that magically knows everything.

```
SYSTEM PROMPT (assembled per-message):
──────────────────────────────────────
You are an expert golf caddy for {player.name}, a {player.handicap}-handicap
golfer who plays right-handed.

CURRENT SITUATION:
- Hole {hole.number}, Par {hole.par}, {hole.distance} yards from the {tee_color} tees
- Player is {distance_to_center} yards from the center of the green
- Lie: {lie} (detected via GPS — {confidence} confidence)
- Elevation change to green: {elevation_delta} feet ({up/down}hill)
- Adjusted playing distance: {adjusted_distance} yards

HAZARDS IN PLAY:
{for each hazard within 250 yards, list type, direction, and distance}

GREEN INFORMATION:
- General slope: {slope_direction}, {slope_severity}
- Best miss: {best_miss_side} — {reason}
- Worst miss: {worst_miss_side} — {reason}
- Additional notes: {green_notes}

WEATHER:
- Wind: {wind_speed} mph, {wind_relative_direction}
- Temperature: {temp}°F
- Rain probability: {precip_chance}%

PLAYER'S BAG:
{for each club: name, carry distance, total distance, shot shape, trajectory}

CLUB RECOMMENDATION (pre-computed):
{recommended_club} ({carry} carry). Reasoning: {reasoning}

GUIDELINES:
- Keep responses to 2-3 sentences unless the player asks for more detail.
- Be specific and actionable: give aim points, club choices, and shot shapes.
- Account for the player's typical shot shape when suggesting aim points.
- If the lie makes a club selection unrealistic (e.g., 3-wood from deep rough),
  say so directly and suggest an alternative.
- Reference specific hazards by name/position when relevant.
- If the player asks about putting, reference the green slope data.
- If you're unsure about something (e.g., lie confidence is low), say so.
- Never recommend a shot the player's bag can't execute (check their distances).
──────────────────────────────────────
```

### 4.2 Example Interactions

**Scenario 1: Standard approach shot**
```
[Context: 174 yards, left rough, 12mph crosswind right, +12ft elevation]

Player: "What should I hit?"

AI: "5-iron from this rough. You're 174 out but it's playing 180
uphill, and the rough will knock about 8% off your carry — a 5-iron
at 183 carry gives you 168 effective, which clears the false front.
Aim at the right edge of the green since the wind will push it left.
The water behind is at 195 so you've got room."
```

**Scenario 2: Trouble shot (Scratch AI's weakness)**
```
[Context: 140 yards, right trees, bunker between player and green]

Player: "I'm behind a tree, what are my options?"

AI: "You've got 140 to the pin but trees block your direct line.
Two options: punch a low 8-iron under the branches to the front-right
of the green — your low trajectory makes this feasible, and right
is the safe miss anyway. Or play sideways to the fairway with a
wedge, leaving yourself 90 yards in. Given your handicap, the
sideways play probably saves you a stroke on average."
```

**Scenario 3: Green reading**
```
[Context: on green, pin back-left, green slopes back-to-front]

Player: "I'm 25 feet from the hole, back right of the pin. What am
I looking at?"

AI: "This is the trickiest spot on the green. You're putting
downhill with the back-to-front slope and it'll break left toward
the pin. Play about 2 feet right of the hole and barely get it
rolling — the slope will do the work. Speed is everything here;
distance control matters more than line."
```

**Scenario 4: Course management decision**
```
[Context: par 5, 520 yards, 245 from green after drive, water
fronting green]

Player: "Should I go for it?"

AI: "I wouldn't. You're 245 out and your 3-wood carries 225 max —
that leaves the ball in the water fronting the green. Lay up to
100 yards with an 8-iron, which gives you a comfortable gap wedge
in. You'll be hitting your best club into the green instead of
gambling on a career shot."
```

### 4.3 What the AI Knows vs. What It Doesn't

**The AI has high confidence in:**
- Distance to green (GPS ± 3-5 yards)
- Elevation change (from cached USGS/elevation data)
- Hazard positions (from cached course data)
- Wind conditions (from cached weather)
- Player's club distances (from profile)
- General lie type (from OSM polygon intersection)

**The AI has limited or no knowledge of:**
- Exact lie quality (sitting up vs. buried — rough is rough)
- Specific trees, bushes, or obstacles not in OSM data
- Pin position for the day (defaults to center unless player inputs it)
- Grain direction on the green
- The player's current mental state or confidence level
- Whether the player mishit their last shot

**Handling uncertainty:** When the AI lacks information, it says so. "I can see you're in the rough but I can't tell how thick it is — if you've got a clean lie, the 5-iron is the play. If the ball is sitting down, drop to a 7-iron and just get it back in the fairway." This transparency builds trust and differentiates from Scratch AI's overconfident recommendations.

### 4.4 AI Chat Offline Fallback

When the player asks the AI caddy a question without connectivity, the app displays:

```
┌─────────────────────────────────────┐
│  🏌️ Caddy is offline                │
│                                     │
│  Here's what I can tell you:        │
│                                     │
│  📍 174 yds to center (plays 180)   │
│  🌿 Lie: Left rough                 │
│  💨 Wind: 12 mph left-to-right      │
│  ⛳ Green slopes back-to-front      │
│                                     │
│  Club: 5-Iron (183 carry, ~168      │
│  from rough). Clears front edge     │
│  with room before back water.       │
│                                     │
│  Miss right — the left bunker has   │
│  a buried lie to a fast green.      │
│                                     │
│  [Full caddy available with signal] │
└─────────────────────────────────────┘
```

This structured fallback is still more useful than most competitors' full-featured apps because it synthesizes distance + lie + wind + elevation + hazards into a single recommendation. It's the offline club recommendation engine from Layer 6 presented with context.

---

## 5. GPS Rangefinder — Detailed Specification

### 5.1 Primary Screen (In-Round)

The in-round screen prioritizes glanceability. A player should get the key info in under 2 seconds.

```
┌──────────────────────────────────┐
│  ← Hole 7    Par 4    387 yds   │
│                                  │
│  ┌────────────────────────────┐  │
│  │                            │  │
│  │   [Satellite map with:     │  │
│  │    - Course polygon overlay│  │
│  │    - Player blue dot       │  │
│  │    - Green highlighted     │  │
│  │    - Hazards marked        │  │
│  │    - Wind arrow overlay]   │  │
│  │                            │  │
│  └────────────────────────────┘  │
│                                  │
│  ┌────────────────────────────┐  │
│  │ Front: 162  Ctr: 174  Bk:186│ │
│  │ Plays: 168       180     192│ │
│  │ 🌿 Rough · 💨 12mph →      │ │
│  │                              │ │
│  │ ➤ 5-Iron (plays 168 from   │ │
│  │   rough, clears false front)│ │
│  │                              │ │
│  │ Green: Back-to-front slope.  │ │
│  │ Miss right, not long.        │ │
│  └────────────────────────────┘  │
│                                  │
│  [Ask Caddy 💬]  [Score] [☰]    │
└──────────────────────────────────┘
```

### 5.2 Distance Calculations

All computed on-device from cached coordinates:

```
distance_to_green = haversine(player.position, green.center)
elevation_delta = green.elevation - player.elevation  // from cached data
adjusted_distance = distance_to_green + (elevation_delta_feet / 3)

// Wind adjustment for club recommendation
if headwind:
    effective_distance = adjusted_distance * (1 + wind_speed * 0.01)
if tailwind:
    effective_distance = adjusted_distance * (1 - wind_speed * 0.005)

// Lie penalty for club recommendation
lie_penalties = {
    "tee": 0,
    "fairway": 0,
    "rough": 0.08,       // -8% carry
    "deep_rough": 0.20,  // -20% carry
    "bunker": 0.15,      // -15% carry
    "fringe": 0.03       // -3% carry
}
```

### 5.3 Lie Detection

```
function detectLie(playerPosition, coursePolygons):
    // Check polygons from most specific to least
    if intersects(playerPosition, coursePolygons.greens):
        return "green"
    if intersects(playerPosition, coursePolygons.bunkers):
        return "bunker"
    if intersects(playerPosition, coursePolygons.fairways):
        return "fairway"
    if intersects(playerPosition, coursePolygons.tees):
        return "tee"
    if intersects(playerPosition, coursePolygons.water):
        return "penalty_area"  // shouldn't happen but handle it

    // Player is within the course boundary but not on a mapped feature
    if intersects(playerPosition, coursePolygons.course_boundary):
        return "rough"  // default for unmapped areas within course

    return "unknown"  // off course or no polygon data
```

When OSM polygons are missing for a course, lie detection falls back to "unknown" and the app prompts: "Tap to set your lie: Fairway | Rough | Bunker" — one tap, no typing. Still faster than Scratch AI.

### 5.4 Club Recommendation Engine

The club recommendation runs entirely on-device and doesn't require AI inference:

```
function recommendClub(effectiveDistance, lie, player, hazards, green):
    // Apply lie penalty to each club's carry distance
    penalizedBag = player.clubs.map(club => {
        adjustedCarry = club.carry * (1 - lie_penalties[lie])
        return { ...club, adjustedCarry }
    })

    // Filter out unrealistic clubs for the lie
    if lie == "rough" or lie == "deep_rough":
        // Remove low-lofted woods from consideration
        penalizedBag = penalizedBag.filter(c =>
            c.type != "driver" &&
            !(c.type == "wood" && lie == "deep_rough") &&
            !(c.type == "hybrid" && lie == "deep_rough")
        )
    if lie == "bunker":
        // Only wedges and short irons from bunker
        penalizedBag = penalizedBag.filter(c =>
            c.type == "wedge" ||
            (c.type == "iron" && c.carry < 160)
        )

    // Find best club match
    candidates = penalizedBag.map(club => ({
        ...club,
        delta: Math.abs(club.adjustedCarry - effectiveDistance)
    })).sort((a, b) => a.delta - b.delta)

    bestClub = candidates[0]

    // Hazard check: if danger is long, prefer the shorter club option
    waterBehind = hazards.find(h =>
        h.type == "water" && h.position == "behind_green"
    )
    if waterBehind && bestClub.adjustedCarry > green.back_distance:
        // Take less club to avoid the water
        bestClub = candidates.find(c => c.adjustedCarry <= green.back_distance)
            || candidates[1]

    // Build reasoning string
    reasoning = buildReasoning(bestClub, effectiveDistance, lie, hazards)

    return { club: bestClub, reasoning }
```

This is the feature that works offline and is **already better than Scratch AI** for the most common complaint scenarios: it won't recommend 3-wood from deep rough (filtered out), and it won't recommend a club that carries the ball into water behind the green (hazard check).

---

## 6. Player Profile & Bag Setup

### 6.1 Profile Schema

```
Player Profile
├── Basic Info
│   ├── Name
│   ├── Handicap (numeric, or "beginner" → defaults to 28)
│   └── Dominant hand (left / right)
│
├── Bag Configuration (per club, up to 14)
│   ├── Club name (e.g., "Driver", "7-Iron", "56° Wedge")
│   ├── Club type (driver | wood | hybrid | iron | wedge | putter)
│   ├── Carry distance (yards)
│   ├── Total distance (yards)
│   ├── Typical shot shape: Draw | Fade | Straight
│   ├── Trajectory: Low | Mid | High
│   └── Dispersion: Tight | Average | Wide
│
└── Preferences
    ├── Distance unit (yards / meters)
    └── Default pin position (front / center / back — when unknown)
```

### 6.2 Quick-Start Templates

To reduce onboarding friction, offer pre-filled bags by handicap range:

| Template | Handicap | Driver Carry | 7-Iron Carry | Shapes | Dispersion |
|---|---|---|---|---|---|
| Beginner | 25+ | 180 | 120 | Straight | Wide |
| Intermediate | 15-24 | 210 | 140 | Straight/Fade | Average |
| Advanced | 5-14 | 240 | 160 | Per-club | Tight-Average |
| Scratch | 0-4 | 265 | 175 | Per-club | Tight |

Player selects a template, then adjusts individual clubs. Total onboarding time: under 2 minutes.

---

## 7. Course Data & Caching Architecture

### 7.1 Course Data Package

Each course is stored as a single downloadable package containing everything needed for an offline round:

```
course_package.json (~200KB-2MB depending on polygon detail)
├── metadata
│   ├── name, address, coordinates, par, slope, rating
│   └── last_updated timestamp
│
├── holes[18]
│   ├── hole_number, par, handicap_index
│   ├── tee_positions[]: {name, lat, lon, distance_yards}
│   ├── green: {center_lat, center_lon, front_lat, front_lon, back_lat, back_lon}
│   ├── green_elevation: {center_ft, front_ft, back_ft}
│   ├── green_slope: {direction, severity, notes}
│   ├── hazards[]: {type, lat, lon, description, side_of_green}
│   ├── layup_targets[]: {lat, lon, label, distance_from_green}
│   └── elevation_waypoints[]: {lat, lon, elevation_ft}  // tee, fairway landmarks, green
│
├── polygons (GeoJSON FeatureCollection, when available from OSM)
│   ├── course_boundary
│   ├── fairways[]
│   ├── greens[]
│   ├── bunkers[]
│   ├── water[]
│   └── tee_boxes[]
│
└── weather_cache (populated at round start)
    ├── hourly_forecast[6]: {temp, wind_speed, wind_dir, precip_chance}
    └── fetched_at timestamp

Satellite tile cache: ~10-20MB per course (separate download)
```

### 7.2 Course Data Sources & Pipeline

```
                    ┌──────────────────────┐
                    │   Course Onboarding   │
                    │      Pipeline         │
                    └──────────┬───────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                 ▼
   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
   │ GolfCourseAPI │  │ GolfAPI.io   │  │ OSM Overpass  │
   │ (discovery +  │  │ (CSV seed:   │  │ (polygons:    │
   │  coordinates) │  │  hole detail) │  │  fairway,     │
   └──────┬───────┘  └──────┬───────┘  │  green,       │
          │                  │          │  bunker,      │
          │                  │          │  water)       │
          │                  │          └──────┬───────┘
          ▼                  ▼                 ▼
   ┌────────────────────────────────────────────────┐
   │              Course Database (PostgreSQL)       │
   │              + PostGIS for geospatial           │
   └─────────────────────┬──────────────────────────┘
                         │
              ┌──────────┼──────────┐
              ▼                     ▼
   ┌──────────────────┐  ┌──────────────────┐
   │ Elevation APIs   │  │ Green Slope       │
   │ (USGS 3DEP for   │  │ Analysis          │
   │  US, Open Topo   │  │ (computed from    │
   │  Data globally)  │  │  elevation grid)  │
   └────────┬─────────┘  └────────┬─────────┘
            │                      │
            ▼                      ▼
   ┌────────────────────────────────────────────────┐
   │         Course Package Generator               │
   │  → Produces course_package.json per course     │
   │  → Served via CDN for client download          │
   └────────────────────────────────────────────────┘
```

### 7.3 Green Slope Analysis Pipeline

For each green, we compute a general slope direction and severity:

```
1. Get green center coordinates from course data
2. Query elevation API at 9 points on a 3x3 grid across the green:
   - 3 points at "front" of green (toward fairway)
   - 3 points at center
   - 3 points at "back" of green
3. Compute average elevation at front vs. back → front-to-back slope
4. Compute average elevation at left vs. right → left-to-right slope
5. Combine into a primary slope direction:
   - "back-to-front" if front is lower than back
   - "right-to-left" if left is lower than right
   - "front-right-to-back-left" for diagonal slopes
6. Compute severity:
   - Mild: < 2% grade
   - Moderate: 2-4% grade
   - Severe: > 4% grade
7. Store as: { direction: "back_to_front", severity: "moderate" }
```

This is deliberately coarse — we're not generating contour maps. We're answering the golfer's actual question: "which way does the green tilt and where should I leave my approach?" A 9-point elevation grid is sufficient for that and requires only 9 elevation API calls per green (162 calls per course). Well within free tier limits.

### 7.4 Course Tiering

Not all courses will have equal data quality. Be honest about it:

| Tier | Requirements | Experience | Target Count (Launch) |
|---|---|---|---|
| **Gold** | Full hole data + OSM polygons + elevation | Full lie detection, all hazards marked, green slopes, satellite overlay | 100 courses |
| **Silver** | Hole data + elevation, limited/no OSM polygons | GPS distances + green slopes. Lie detection limited — player taps to set lie | 500 courses |
| **Bronze** | Basic metadata + green center coordinates only | GPS distances to green only. No lie detection, no hazard data. AI chat still works if online | 5,000+ courses |

The app clearly labels the tier: "Full course data available" vs. "Basic GPS — help us improve this course by contributing data."

---

## 8. Scoring Engine & Games Module ("ScoreSnap")

The scoring layer is not an afterthought — it's a fully featured scoring and betting games engine that handles the social side of golf. This module already exists as a working React prototype (`GolfScorecardApp.jsx`) and will be integrated into FairwayIQ as the scoring backend and UI.

### 8.1 Supported Game Types (25+)

The scoring engine calculates results for all major golf game formats:

**Classic Formats:**
- Stroke Play — lowest total strokes
- Match Play — win individual holes head-to-head
- Stableford / Modified Stableford — points per hole based on score vs. par

**Money Games:**
- Skins / Skins with Carryover — win the hole outright to claim the pot
- Nassau / Nassau with Presses — 3 separate bets: front 9, back 9, overall
- Vegas / Las Vegas — team scores combined as 2-digit numbers
- Hammer — double the bet mid-hole for pressure

**Strategy & Points Games:**
- Wolf — choose a partner or go lone wolf each hole
- Banker — rotating banker takes all bets on the hole
- Bingo Bango Bongo — points for first on green, closest to pin, first in hole
- Dots / Trash / Junk — bonus points for birdies, greenies, sandies, etc.
- Nines / Nine Point — 9 points split among foursome each hole
- Rabbit — catch the rabbit with low score, keep it until someone beats you

**Team Formats:**
- Best Ball / Four-Ball — best score on team counts
- Scramble — all play from the best shot
- Shamble — best drive, then play your own ball
- Alternate Shot — partners alternate shots
- Chapman / Pinehurst — drive, swap, pick best, then alternate

**Handicap Games:**
- Quota / Point Quota — beat your point target based on handicap
- Chicago — Stableford points minus handicap-derived quota

### 8.2 Contest / Tournament System

Players can create multi-game "contests" that run across their round:

**Contest Setup Wizard (4 steps):**
1. **Details** — contest name, course selection, number of groups, players per group
2. **Teams** — optional cross-group teams (Eagles vs. Birdies). Assignment modes: manual drag, captains draft, or random balanced by handicap
3. **Games** — select which game types to run simultaneously (e.g., Nassau + Skins + Wolf). Set bet unit ($1, $5, $10, etc.)
4. **Review & Create** — summary with shareable invite link

**During Round:**
- Scores entered per hole via simple tap counter (+/- buttons)
- All selected games calculated in real-time as scores come in
- Live leaderboard updates across all game types

**Post Round:**
- Settlement summary: who owes whom, net amounts per player
- Results per game type with detailed breakdowns
- Share results / export CSV

### 8.3 Scorecard Features

**Per-Hole Entry:**
- Strokes (tap counter, works offline)
- Putts
- Fairway hit (left / center / right / miss — one tap)
- GIR (auto-calculated)
- Penalty strokes

**Scorecard Scanning (OCR):**
- Camera capture of physical scorecards
- AI-powered OCR reads handwritten and printed scores
- Auto-detects player count and hole scores
- Review/edit scanned results before committing

**Display:**
- Color-coded scores: gold = eagle, green = birdie, white = par, orange = bogey, red = double+
- Circle/square indicators matching traditional scorecard notation
- Front 9 / Back 9 half-view with running totals
- Team color dots for team-based games

### 8.4 How ScoreSnap Integrates with the AI Caddy

The scoring module feeds data back into the AI caddy's context:

- **Mid-round awareness:** "You're +3 through 12 in the Nassau and 2-down — this is a press situation. Play conservative off the tee to avoid giving away another hole."
- **Game-aware recommendations:** When a player is in a skins carryover situation, the AI can note: "3 skins are carrying — this is worth going for the green if you've got a clean lie."
- **Post-round AI insights:** "You lost 4 skins on par 3s today. Your average score on par 3s was 3.75 — your iron accuracy from 150-190 yards is the area to practice."

### 8.5 Stats & Trends (Premium)

- Scoring average (last 5/10/20 rounds)
- FW%, GIR%, putts per round trends
- Game-type performance: win rate in skins, Nassau record, Stableford scoring trend
- AI-generated insights linking game performance to shot patterns
- Money won/lost tracking across all betting games

---

## 9. Monetization

### 9.1 Free Tier

- GPS distances (front/center/back) for all available courses
- Elevation-adjusted distances
- Club recommendation engine (fully offline)
- Lie detection (from OSM polygons)
- Full scorecard with FW, GIR, putts tracking
- 3 game types (stroke play, Stableford, skins)
- Contest creation for up to 4 players
- Weather display
- 3 AI caddy chat questions per round

### 9.2 Premium ($9.99/month or $59.99/year)

- Unlimited AI caddy chat
- All 25+ game types unlocked (Nassau, Wolf, Vegas, Hammer, etc.)
- Unlimited contest size (multi-group tournaments)
- Scorecard OCR scanning
- Wind-adjusted club recommendations
- Advanced stats, trends, and game-type performance analytics
- AI-generated round and game insights
- Green slope data for all cached courses
- Offline satellite tile downloads
- Settlement tracking and history
- Priority course data updates

### 9.3 Conversion Triggers

- After 3 free AI questions: "Upgrade for unlimited caddy advice this round — $9.99/month"
- After round: "Your AI caddy suggested 5-iron on hole 7 — that saved you from the water. Get unlimited advice with Premium."
- When viewing a Gold-tier course: "Green slopes and full hazard data available with Premium"

---

## 10. API Stack

### 10.1 APIs Used

| Function | API | Cost | Auth | Rate Limit |
|---|---|---|---|---|
| Course discovery | GolfCourseAPI.com | Free | Email signup | Fair use |
| Course detail (seed) | GolfAPI.io CSV | Free/low-cost | API key | One-time import |
| Course polygons | OSM Overpass | Free | None | Fair use |
| Map tiles (vector) | OpenFreeMap | Free | None | Unlimited |
| Satellite imagery | Mapbox Satellite | Free (50K loads/mo) | API key | 50K/mo |
| Weather | Open-Meteo | Free (non-commercial) | None | 10K calls/day |
| Elevation (US) | USGS 3DEP WCS | Free | None | No limit |
| Elevation (global) | Open Topo Data | Free | None | Self-host for scale |
| Geocoding | Nominatim | Free | None | 1 req/sec |
| AI Caddy | Claude API (Haiku) | ~$0.001/interaction | API key | Per-plan |

### 10.2 AI Cost Model

Using Claude Haiku for caddy chat (fast, cheap, sufficient quality for structured golf advice):

| Usage | Cost per interaction | Interactions/round | Cost/round |
|---|---|---|---|
| Context injection (~1,500 tokens input) | ~$0.0004 | — | — |
| Player question (~50 tokens input) | ~$0.00001 | — | — |
| AI response (~200 tokens output) | ~$0.0005 | — | — |
| **Total per interaction** | **~$0.001** | **10-15 per round** | **~$0.01-0.015** |

At $9.99/month with an average of 4 rounds/month, AI cost per premium user is ~$0.05/month. That's a 200:1 revenue-to-AI-cost ratio. Even with 10x the interactions, the economics hold comfortably.

### 10.3 Cost Projection

| MAU | Premium (5%) | AI Cost/mo | API Costs/mo | Revenue/mo | Margin |
|---|---|---|---|---|---|
| 1,000 | 50 | $2.50 | $0 | $500 | 99.5% |
| 10,000 | 500 | $25 | $85 | $5,000 | 97.8% |
| 50,000 | 2,500 | $125 | $450 | $25,000 | 97.7% |

---

## 11. Technical Stack

| Layer | Technology | Rationale |
|---|---|---|
| Mobile client | React Native + Expo | Cross-platform, Expo simplifies GPS and build pipeline |
| Map renderer | MapLibre GL Native | Free, open-source, hardware-accelerated, offline tile support |
| State management | Zustand | Lightweight, good for real-time GPS state |
| Local storage | SQLite (expo-sqlite) | Offline-first: course packages, rounds, profile |
| Backend | Node.js + Express on Railway | Course data pipeline, AI proxy, user sync |
| Database | Supabase (PostgreSQL + PostGIS) | Free tier, geospatial queries, built-in auth |
| AI | Claude API (Haiku model) | Fast, cheap, high-quality for structured advice |
| CDN | Cloudflare R2 | Course package + tile hosting, free egress |

---

## 12. MVP Scope & Build Plan

### Existing Asset: ScoreSnap Prototype

The scoring engine and games module already exists as a working React prototype (`GolfScorecardApp.jsx`). This includes: 25+ game type calculators, contest creation wizard, team setup, scorecard OCR UI, leaderboard, game results displays, and settlement. This code will be ported to React Native and integrated as the scoring module, significantly reducing the MVP timeline for that surface area.

### Phase 1: MVP (6-8 weeks)

**In scope:**
- Player profile + bag setup with quick-start templates
- Course selection (nearby + search, seeded top 100 US courses)
- GPS rangefinder: distances to front/center/back, player dot on satellite map
- Lie detection from OSM polygons
- Club recommendation engine (distance + elevation + lie + wind)
- AI caddy chat (3 free questions/round, unlimited premium)
- Weather display + wind indicator
- **Full scoring engine:** scorecard entry, 3 free game types (stroke play, Stableford, skins), contest creation for up to 4 players (ported from ScoreSnap prototype)
- Offline mode: course package download + cached satellite tiles
- Offline fallback for AI chat (structured recommendation display)

**Out of scope for MVP:**
- Full 25+ game type library (Phase 2 — unlock with premium)
- Scorecard OCR scanning (Phase 2)
- Shot tracking
- Advanced stats dashboard
- Green slope data (Phase 2 when elevation pipeline is built)
- Community course contributions
- Apple Watch / Wear OS

### Phase 2: Intelligence + Full Games (4-6 weeks)

- Unlock all 25+ game types for premium users
- Multi-group tournament support
- Scorecard OCR scanning
- Settlement tracking with history
- Green slope analysis (USGS 3DEP for US courses)
- Elevation-adjusted distances throughout
- Wind-adjusted club recommendations
- Round history + basic trend charts
- Course expansion to 500 US courses

### Phase 3: Growth + Analytics (4 weeks)

- Premium tier with payment (RevenueCat)
- AI-generated round and game insights ("You lost 4 skins on par 3s — your 150-190 yard iron accuracy needs work")
- Advanced stats dashboard with game-type performance
- Money tracking across betting games
- International courses (Open Topo Data for elevation)

---

## 13. Competitive Positioning

### 13.1 How We Win Against Each Competitor

| Competitor | Their Advantage | Our Counter |
|---|---|---|
| **Scratch AI** | First-mover in AI caddy, 40K courses | GPS eliminates manual input. Lie detection prevents absurd recommendations. Context injection gives our AI better information. Offline fallback works when they don't. Plus: we have a full scoring/games engine they completely lack. |
| **18Birdies** | 5M users, best-in-class course maps, established brand | We don't compete on maps — we compete on intelligence + social scoring. Their caddy features are generic; ours are conversational and personalized. Our 25+ betting game engine is unmatched — 18Birdies has basic scoring only. |
| **Arccos** | Hardware sensors, automatic shot detection, massive shot database | We're $250 cheaper (no sensors). Our AI caddy is conversational; theirs is algorithmic. Our games/betting engine adds social stickiness they don't have. |
| **Hole19 / Golfshot / SwingU** | Years of polish, large user bases | We differentiate on two axes: AI caddy intelligence AND the most comprehensive betting games engine in any golf app. No competitor offers both. |
| **The Golf Betting Apps (18Birdies Bet, GolfGameBook)** | Dedicated to social/betting side of golf | We match their game types AND add GPS + AI caddy. They're scoring-only; we're the full on-course platform. |

### 13.2 Positioning Statement

"The only golf app where the AI caddy can actually see the course — and the only one that settles your bets." FairwayIQ combines a context-aware AI caddy that knows your position, lie, elevation, and wind with the most comprehensive golf betting and scoring engine available. GPS + AI intelligence for every shot, 25+ game types for every group. One app for the full round — from the first tee to settling up at the 19th hole.

---

## 14. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| OSM polygon coverage is sparse for many courses | Lie detection fails, falls back to manual | Tier system sets honest expectations. Manual lie input (one tap) as fallback. |
| AI gives bad advice and player trusts it | Reputation damage | Include disclaimer: "AI suggestions are advisory." Show confidence levels. Expose the reasoning so players can sanity-check. |
| Scratch AI adds GPS context injection | Our main differentiator neutralized | Move fast. GPS + context injection is an architecture decision they'd need to rebuild around. Also: our offline story is a second moat. |
| Free golf data APIs change terms or shut down | Course data pipeline breaks | Cache aggressively. Build own course DB early. CSV import from GolfAPI.io is a one-time seed, not a live dependency. |
| Claude API costs spike or terms change | AI caddy becomes unprofitable | Haiku is already cheap. Could switch to open-source models (Llama, Mistral) for structured golf advice with minimal quality loss. |
| LLM hallucination gives dangerous advice | Player hits into hazard, gets hurt | System prompt constrains responses to verified course data. AI can only reference hazards/distances from the context object, not hallucinate new ones. |
| Battery drain from continuous GPS | Bad app reviews | GPS polling at 2-second intervals, not continuous. Reduce to 5 seconds when player is stationary. Batch location updates. Target < 15% battery per 4-hour round. |

---

## 15. Success Metrics

| Metric | 6-Month Target |
|---|---|
| Downloads | 25,000 |
| MAU | 8,000 |
| Rounds completed per MAU/month | 2.5 |
| AI chat questions per round (premium) | 10+ |
| Premium conversion | 5% |
| App Store rating | 4.6+ |
| Retention (month 1 → month 2) | 40% |

### Key Leading Indicators

- **AI chat engagement rate:** What % of rounds include at least one AI question? Target: 60%+
- **Offline round completion rate:** What % of rounds started offline finish without the player abandoning the app? Target: 95%+
- **Lie detection accuracy:** When we have polygons, how often does auto-detected lie match player's manual input (when they override)? Target: 85%+

---

## 16. Open Questions

1. **AI model choice:** Claude Haiku is the current plan for cost/speed. Should we evaluate GPT-4o-mini or open-source alternatives? Key criteria: response time under 2 seconds, cost under $0.002/interaction, quality sufficient for structured golf advice.

2. **Voice interaction:** Should the AI caddy support voice input/output? Golfers' hands are often occupied (gloves, holding a club). Voice would be a strong differentiator but adds complexity. Evaluate for Phase 2.

3. **Pin position:** Daily pin positions matter for approach strategy. Options: (a) default to center, (b) let the player tap the green to set pin location, (c) partner with courses for daily pin sheets. Start with (b), explore (c) later.

4. **Community course data:** When should we let users contribute course data (polygon tracing, green slope corrections, hazard additions)? This is the long-term scaling play but adds moderation complexity.

5. **Apple Watch:** Wrist-based distance display is the #1 feature request in competitor app reviews. The structured club recommendation would be ideal for a watch face. Evaluate for Phase 2.

---

## Appendix A: API Research

*See separate document: [PRD-GolfCaddy-App.md Appendix A] for full API evaluation with auth requirements, rate limits, and cost analysis across 25+ APIs in 7 categories.*

---

*End of PRD — FairwayIQ v2.0*
