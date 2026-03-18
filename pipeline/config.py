"""
Pipeline configuration.
All tunable parameters in one place — Karpathy rule: know your config.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

# ── Paths ──────────────────────────────────────────────────────────────
PIPELINE_ROOT = Path(__file__).parent
DATA_DIR = PIPELINE_ROOT / "data"
NAIP_TILES_DIR = DATA_DIR / "naip_tiles"
LABELS_DIR = DATA_DIR / "labels"
TEST_SET_DIR = DATA_DIR / "test_set"
OUTPUT_DIR = PIPELINE_ROOT / "output"
EXPERIMENTS_DIR = PIPELINE_ROOT / "experiments"

# ── NAIP Settings ──────────────────────────────────────────────────────
# NAIP is available on AWS Open Data (no key needed)
NAIP_STAC_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"
NAIP_COLLECTION = "naip"
NAIP_TILE_SIZE_M = 1500       # meters per side, centered on course
NAIP_TARGET_RESOLUTION = 0.6  # meters/pixel (NAIP native)
# Preferred NAIP year — most recent complete coverage
NAIP_PREFERRED_YEARS = [2023, 2022, 2021, 2024]

# ── NDVI Thresholds ────────────────────────────────────────────────────
# These are the starting points — the eval loop will optimize them
NDVI_MAINTAINED_GRASS = 0.40    # Above this = fairway/green candidate
NDVI_LIGHT_ROUGH = 0.25         # Between this and maintained = rough
NDVI_BARE_GROUND = 0.12         # Below this = sand/cart path/building
NDVI_WATER = -0.05              # Below this = water

# ── Spatial Heuristics ─────────────────────────────────────────────────
MIN_GREEN_AREA_M2 = 200         # Greens are at least 200 sq meters
MAX_GREEN_AREA_M2 = 2500        # Greens are at most 2500 sq meters
MIN_FAIRWAY_AREA_M2 = 500       # Minimum fairway polygon area
MIN_BUNKER_AREA_M2 = 15         # Bunkers can be small
MAX_BUNKER_AREA_M2 = 1500       # But not enormous
MIN_WATER_AREA_M2 = 50          # Filter tiny water artifacts

# Green detection: compact shape near hole endpoint
GREEN_COMPACTNESS_THRESHOLD = 0.4  # circularity: 4π·area/perimeter²
GREEN_SEARCH_RADIUS_M = 50         # Look within 50m of known green center

# ── Polygon Post-Processing ───────────────────────────────────────────
SIMPLIFY_TOLERANCE_M = 1.5    # Douglas-Peucker simplification tolerance
SMOOTH_ITERATIONS = 2          # Chaikin smoothing iterations
MIN_POLYGON_VERTICES = 4       # Drop degenerate polygons

# ── Evaluation ─────────────────────────────────────────────────────────
TEST_SET_SIZE = 60             # Held-out courses with OSM ground truth
VALIDATION_SET_SIZE = 30       # For hyperparameter tuning
# Classes in priority order for lie detection
CLASSES = ["fairway", "green", "bunker", "water", "tee_box"]
# IoU thresholds for tier qualification
SILVER_PLUS_MIN_IOU = 0.60     # Minimum mean IoU for Silver+ tier
GOLD_ML_MIN_IOU = 0.80         # ML polygons this good ≈ Gold quality

# ── Mapbox (validation imagery) ────────────────────────────────────────
MAPBOX_ACCESS_TOKEN = os.getenv("MAPBOX_ACCESS_TOKEN", "")
MAPBOX_STYLE = "mapbox/satellite-v9"
MAPBOX_ZOOM = 17               # ~1.2m/pixel — good for visual validation
MAPBOX_TILE_SIZE = 512

# ── API Rate Limits ────────────────────────────────────────────────────
OVERPASS_DELAY_S = 1.0         # Seconds between Overpass requests
NAIP_CONCURRENT_DOWNLOADS = 4  # Parallel NAIP tile downloads
MAPBOX_REQUESTS_PER_MIN = 600  # Stay well under rate limits

# ── Experiment Tracking ────────────────────────────────────────────────
# Every run gets a unique experiment ID
# Format: {experiment_name}_{timestamp}
EXPERIMENT_LOG = EXPERIMENTS_DIR / "leaderboard.json"
