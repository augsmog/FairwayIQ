# Satellite Segmentation Pipeline — Feature Spec

**Author:** FairwayIQ Engineering
**Date:** 2026-03-17
**Status:** Draft

---

## Problem Statement

FairwayIQ's lie detection (fairway/rough/bunker/green) depends on polygon data from OpenStreetMap, but OSM golf coverage is inconsistent. Most US courses have only a boundary polygon — they lack the fine-grained `golf=fairway`, `golf=green`, `golf=bunker` tags that power accurate lie detection and club recommendations. This means the majority of courses default to Bronze tier (no polygons, lie = "unknown"), which degrades the AI caddy experience to the point of being a glorified yardage app.

We need to generate high-quality course polygons for ~16,000 US courses at near-zero marginal cost, using free satellite imagery (NAIP) and a self-improving ML pipeline.

**Who is affected:** Every user playing a course without detailed OSM mapping (estimated 85%+ of US courses).

**Cost of not solving:** The core value proposition — an AI caddy that knows your lie and recommends clubs accordingly — doesn't work without polygons. Users on Bronze-tier courses get generic advice instead of situation-aware recommendations.

---

## Goals

1. **Coverage:** Generate polygon data (fairways, greens, bunkers, water, tee boxes) for 2,000–3,000 priority US courses by launch, scaling to 16,000 by June 2026.
2. **Accuracy:** Achieve ≥75% mean IoU (intersection over union) against OSM ground truth for fairway and green polygons — sufficient for lie detection at 5m GPS accuracy.
3. **Cost:** Total pipeline cost under $500, including any paid API usage for label generation or validation imagery.
4. **Autonomy:** Pipeline runs as a batch job that a solo engineer can operate — no manual annotation, no per-course tuning.
5. **Self-improvement:** Built-in evaluation loop (Karpathy method) that measures every experiment against a held-out test set, so changes are always evidence-based.

---

## Non-Goals

- **International courses** — US-only for v1. Sentinel-2 (10m) isn't high enough resolution for bunker/green detection. International expansion is a separate initiative.
- **Real-time processing** — This is a batch pipeline that pre-computes polygons. No on-device ML inference.
- **Custom model architecture** — We use established architectures (U-Net, SegFormer, or SAM). No novel research.
- **Sub-meter precision** — GPS accuracy on phones is 3–5m. Polygon boundaries accurate to ~2m are more than sufficient.
- **Replacing OSM** — Where OSM has Gold-tier data, we use it. This pipeline fills gaps, not replaces existing good data.

---

## Architecture

### Pipeline Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                    SATELLITE SEGMENTATION PIPELINE                   │
│                                                                      │
│  ┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────────┐  │
│  │ 01_fetch  │───▶│02_ndvi   │───▶│03_label  │───▶│04_eval       │  │
│  │ NAIP tile │    │baseline  │    │generator │    │(Karpathy     │  │
│  │ per course│    │threshold │    │OSM+Mapbox│    │ eval loop)   │  │
│  └──────────┘    └──────────┘    └──────────┘    └──────┬───────┘  │
│                                                          │          │
│                                        ┌─────────────────▼───────┐  │
│                                        │ 05_export               │  │
│                                        │ GeoJSON → CoursePolygons│  │
│                                        └─────────────────┬───────┘  │
│                                                          │          │
└──────────────────────────────────────────────────────────┼──────────┘
                                                           │
                              ┌─────────────────────────────▼──────────┐
                              │  course-packager.ts                     │
                              │  (existing — consumes CoursePolygons)   │
                              └────────────────────────────────────────┘
```

### Data Sources

| Source | Resolution | Cost | Coverage | Use |
|--------|-----------|------|----------|-----|
| NAIP (USDA) | 0.3–0.6m, 4-band (RGBIR) | Free | Continental US | Primary imagery input |
| OSM Overpass | Vector polygons | Free | ~15% of US courses have detail | Ground truth labels |
| Mapbox Static | ~0.5m RGB | Free tier (750k req/mo) | Global | Visual validation + label assist |
| USGS 3DEP | Elevation point query | Free | US | Already integrated |

### Karpathy Experimentation Model

Following the "Recipe for Training Neural Networks" methodology:

**Step 1: Become one with the data.** Visualize NAIP tiles, understand band distributions, identify failure modes before writing any model code.

**Step 2: Set up end-to-end training/evaluation skeleton.** Get a complete pipeline working with the dumbest possible model (NDVI thresholding). Measure IoU. This is baseline.

**Step 3: Overfit.** If a model can't overfit a small training set, something is broken. Verify on 10 courses with known OSM polygons.

**Step 4: Regularize.** Only add complexity (data augmentation, larger models) when you have evidence the simple thing plateaued.

**Step 5: Tune.** Systematic hyperparameter search guided by the eval loop, not gut feeling.

**The eval loop is the most important artifact.** Every experiment gets a score. Every change is measured. No "I think this looks better" — only "IoU went from 0.72 to 0.76."

---

## Pipeline Components

### 01 — NAIP Tile Fetcher (`01_fetch_naip.py`)

**Input:** Course ID, center lat/lon, bounding box
**Output:** 4-band GeoTIFF tile (RGB + Near-Infrared) cropped to course extent

**Data source:** USDA NAIP imagery via USGS TNM (The National Map) API or AWS Open Data Registry (`s3://naip-analytic/`).

**Key decisions:**
- Tile size: 1500m × 1500m centered on course (matches existing OSM fetch radius)
- Resolution: Native NAIP (0.6m for most states, 0.3m where available)
- Storage: ~5–15MB per course tile (4-band TIFF). ~80–240GB for 16k courses.
- Caching: Download once, store locally. Re-fetch only when NAIP updates.

**NAIP access path (AWS Open Data — no API key needed):**
```
s3://naip-analytic/{state}/{year}/{resolution}/rgbir/
```
Indexed by state FIPS code, year, and resolution. Use STAC API (SpatioTemporal Asset Catalog) for spatial queries.

### 02 — NDVI Baseline Segmenter (`02_ndvi_baseline.py`)

**Input:** 4-band NAIP GeoTIFF
**Output:** Per-pixel class mask (fairway, green, bunker, water, rough, tree, unknown)

**This is the "dumbest model" baseline.** No neural network — pure spectral analysis:

```
NDVI = (NIR - Red) / (NIR + Red)
```

**Thresholding heuristics:**
- NDVI > 0.45 → Maintained grass (fairway or green candidate)
- NDVI 0.25–0.45 → Rough or light rough
- NDVI < 0.15 → Bare ground (bunker, cart path, building)
- NDVI < 0.0 → Water

**Refinement with spatial context:**
- Connected component analysis: largest maintained-grass blob near course center → fairway corridor
- Small, compact high-NDVI regions near hole endpoints → greens
- Small low-NDVI regions adjacent to fairways → bunkers
- Large low-NDVI regions → water bodies

**Why this matters:** If NDVI thresholding alone achieves 50%+ IoU, that's a strong signal that the spectral data is sufficient and ML will push it higher. If it gets <30%, we have a data quality problem to solve before adding model complexity.

### 03 — Label Generator (`03_label_generator.py`)

**Input:** Course ID, NAIP tile
**Output:** Pixel-level ground truth mask aligned to the NAIP tile

**Label sources (in priority order):**

1. **OSM detailed polygons** (free, ~15% of US courses have them)
   - Rasterize golf=fairway/green/bunker/tee/water polygons onto the NAIP tile grid
   - These are the highest-quality labels we have
   - Use for training set AND held-out test set

2. **Mapbox Static tiles as visual reference** (free tier)
   - Pull RGB satellite tile at same extent from Mapbox
   - Use for visual comparison / human spot-check of ML outputs
   - NOT used as training labels directly — too noisy

3. **Semi-automated labeling via SAM (Segment Anything)**
   - Run SAM on NAIP tile → get object proposals (no class labels)
   - Classify proposals using NDVI: high-NDVI proposal near hole endpoint = green, etc.
   - Human reviews accept/reject (10x faster than drawing polygons)
   - This generates additional training labels beyond OSM

**Label budget:**
- ~2,400 US courses have some OSM golf detail → ~300 have truly Gold-quality polygons
- Use 240 for training, 60 for held-out test set (never touch during training)
- SAM-assisted labeling adds ~200–500 more courses at ~5 min/course = 15–40 hours total

### 04 — Evaluation Loop (`04_eval.py`)

**This is the heart of the Karpathy method.** Every experiment is scored against the same held-out test set. No exceptions.

**Metrics:**
- **Mean IoU** (intersection over union) — primary metric, per-class and overall
- **Per-class IoU:** fairway, green, bunker, water, tee_box (greens and fairways are most important for lie detection)
- **Precision/Recall per class** — bunkers have high false-positive rates (cart paths look similar)
- **Boundary accuracy** — IoU is forgiving on boundaries; also measure average boundary distance error
- **Confidence calibration** — does the model's confidence correlate with actual accuracy?

**Experiment tracking:**
- Every run writes to `experiments/` directory: config, metrics, sample predictions, timestamp
- Markdown report auto-generated per run comparing to all prior experiments
- `experiments/leaderboard.json` — ranked list of all experiments by mean IoU

**Test set rules:**
- 60 courses with Gold-quality OSM polygons, stratified by region and course type
- NEVER used for training, hyperparameter selection, or any decision except final scoring
- Separate 30-course validation set for hyperparameter tuning

### 05 — GeoJSON Exporter (`05_export.py`)

**Input:** Predicted class mask + course metadata
**Output:** `CoursePolygons` GeoJSON matching the existing TypeScript type

**Processing steps:**
1. Vectorize raster mask → polygons (rasterio.features.shapes)
2. Simplify polygons (Douglas-Peucker, tolerance ~1m) to reduce file size
3. Smooth polygon boundaries (remove jagged pixel artifacts)
4. Assign to correct FeatureCollection by class
5. Add properties: `confidence`, `source: "satellite-ml"`, `model_version`
6. Validate against `CoursePolygons` schema
7. Write to `output/{course_id}/polygons.geojson`

**Output format matches existing type exactly:**
```json
{
  "course_boundary": { "type": "FeatureCollection", "features": [...] },
  "fairways": { "type": "FeatureCollection", "features": [...] },
  "greens": { "type": "FeatureCollection", "features": [...] },
  "bunkers": { "type": "FeatureCollection", "features": [...] },
  "water": { "type": "FeatureCollection", "features": [...] },
  "tee_boxes": { "type": "FeatureCollection", "features": [...] }
}
```

### Pipeline Runner (`run_pipeline.py`)

**End-to-end orchestration with experiment tracking:**

```
run_pipeline.py \
  --courses courses.csv \        # Course list with lat/lon
  --experiment "ndvi-baseline" \  # Experiment name
  --eval-only                     # Just run eval, don't re-process
```

**Modes:**
- `--process` — Fetch tiles + run segmentation for courses
- `--eval` — Evaluate predictions against ground truth
- `--export` — Export GeoJSON for consumption by course-packager
- `--full` — All of the above
- `--compare exp1 exp2` — Side-by-side comparison of two experiments

---

## Integration with Existing Codebase

### Changes to `unified-course-store.ts`

**New polygon source priority:**
```
1. OSM detailed polygons (existing — Gold quality)
2. Satellite ML polygons (new — stored in DB/filesystem)
3. OSM boundary only (existing — Bronze fallback)
```

The `getCoursePolygons()` method gets a new data source check:
- Before querying Overpass, check if pre-computed ML polygons exist for this course
- If ML polygons exist with confidence > threshold, use them
- If OSM returns detailed data, prefer OSM (higher quality ground truth)
- Tier assignment: ML polygons with high confidence = Silver+ (between Silver and Gold)

### New DB Column

Add `polygon_source` column to courses table:
```sql
ALTER TABLE courses ADD COLUMN polygon_source TEXT DEFAULT 'osm';
-- Values: 'osm', 'satellite-ml', 'manual'
```

### Pipeline → Server Bridge

The Python pipeline writes GeoJSON files to `output/{course_id}/polygons.geojson`. A simple Node.js script (`import-ml-polygons.ts`) reads these and bulk-inserts into the database:
- Validates against `CoursePolygons` type
- Sets `polygon_source = 'satellite-ml'`
- Updates `tier` based on polygon completeness
- Skips courses that already have OSM Gold-tier data

---

## Phasing

### Phase 1: Baseline (Weeks 1–3)
- Build pipeline scaffolding + eval loop
- NDVI thresholding baseline on 50 courses with OSM ground truth
- Establish baseline IoU numbers
- **Exit criteria:** End-to-end pipeline runs, eval produces metrics, baseline IoU measured

### Phase 2: ML Model (Weeks 4–6)
- Fine-tune U-Net (or SegFormer) on OSM-labeled NAIP tiles
- SAM-assisted labeling to expand training set
- Systematic experiments: architecture, augmentation, thresholds
- **Exit criteria:** Model IoU exceeds NDVI baseline by ≥10 points on held-out test set

### Phase 3: Scale to 2–3k (Weeks 7–8)
- Batch process priority courses
- Export GeoJSON, import into course-packager
- Quality spot-check on 50 random courses (visual comparison via Mapbox)
- **Exit criteria:** 2,000+ courses have polygon data, ≤5% obvious failure rate on spot-check

### Phase 4: Scale to 16k (Weeks 9–12)
- Process remaining US courses
- Flag low-confidence results for review
- Enable crowdsourced correction via GPS traces (future: log lie corrections from app)
- **Exit criteria:** 16,000 courses have polygon data by June 2026

---

## Budget

| Item | Cost | Notes |
|------|------|-------|
| NAIP imagery | $0 | Free via AWS Open Data / USGS |
| OSM Overpass queries | $0 | Free API |
| Mapbox Static (validation) | $0 | Free tier: 750k requests/month |
| Compute (training) | $0–100 | Google Colab free, or ~$50 on Lambda/RunPod for faster iteration |
| Storage (NAIP tiles) | $0–50 | Local SSD or cheap cloud storage |
| **Total** | **$0–150** | Well under $500 ceiling |

---

## Success Metrics

### Leading (measure weekly during development)
- Mean IoU on held-out test set (target: ≥0.75)
- Per-class IoU: fairway (≥0.80), green (≥0.70), bunker (≥0.50), water (≥0.85)
- Processing throughput: courses per hour (target: ≥100/hr at batch scale)
- Polygon file size: ≤500KB per course (must be reasonable for mobile download)

### Lagging (measure post-launch)
- % of courses at Silver+ tier (target: 95% of US courses)
- Lie detection accuracy on-course (measured via player corrections)
- AI caddy recommendation quality uplift on Silver+ vs Bronze courses
- User engagement lift on courses that gained polygon data

---

## Open Questions

| Question | Owner | Blocking? |
|----------|-------|-----------|
| Which NAIP year has best coverage for most states? (2022 vs 2024) | Engineering | Yes — affects tile fetching |
| Can we access NAIP via STAC API directly or need to go through AWS S3? | Engineering | Yes — affects fetcher implementation |
| What's the minimum IoU threshold for a course to qualify as Silver+? | Product | No — can default to 0.60 and adjust |
| Should we contribute improved polygons back to OSM? | Product/Legal | No — nice-to-have |
| How do we handle courses that have been recently renovated? | Engineering | No — flag stale NAIP and re-process when updated |

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| NAIP coverage gaps in some states | Medium | Medium | Fall back to Sentinel-2 (lower res) or Mapbox |
| NDVI thresholding insufficient for bunker detection | High | Low | Bunkers are smallest features; accept lower IoU, improve over time with ML |
| NAIP imagery is 2+ years stale for some courses | Medium | Low | Cross-reference with Mapbox for recency; flag stale courses |
| OSM ground truth has errors | Low | Medium | Visual validation against Mapbox; outlier detection in eval loop |
| Pipeline too slow for 16k courses | Low | Medium | Parallelize tile fetching; GPU batch inference |
