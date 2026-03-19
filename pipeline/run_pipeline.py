"""
End-to-end Pipeline Runner with Experiment Tracking.

Orchestrates: fetch → segment → label → evaluate → export

Karpathy workflow:
  1. Run baseline with default config
  2. Read the numbers
  3. Change ONE thing
  4. Run again
  5. Did the number go up? Keep. Down? Revert.
  6. Repeat.

Usage:
    # Full pipeline on a course list
    python run_pipeline.py --courses courses.csv --experiment ndvi-v1

    # Just re-evaluate after changing thresholds in config.py
    python run_pipeline.py --eval-only --experiment ndvi-v2 \
        --notes "raised NDVI_MAINTAINED_GRASS from 0.40 to 0.45"

    # Process + evaluate (skip fetch if tiles already cached)
    python run_pipeline.py --courses courses.csv --experiment ndvi-v3 \
        --skip-fetch --notes "added bunker adjacency heuristic"

    # Export production GeoJSON for courses meeting quality bar
    python run_pipeline.py --export --courses courses.csv \
        --min-confidence 0.60

    # Leaderboard
    python run_pipeline.py --leaderboard

    # Compare two experiments
    python run_pipeline.py --compare exp1 exp2
"""

import importlib
import importlib.util
import json
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Optional

import click

from config import (
    NAIP_TILES_DIR,
    LABELS_DIR,
    OUTPUT_DIR,
    EXPERIMENTS_DIR,
    TEST_SET_DIR,
)


# ── Import helpers ─────────────────────────────────────────────────────
# Python module names can't start with digits, so we use importlib.
# Each helper lazily imports its module on first call.

_pipeline_dir = Path(__file__).parent


def _get_module(filename: str):
    """Import a digit-prefixed module using importlib."""
    module_name = filename.replace(".py", "")
    spec = importlib.util.spec_from_file_location(
        module_name, str(_pipeline_dir / filename)
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _lazy(filename: str):
    """Return a lazy-loading wrapper that imports the module on first access."""
    _cache = {}

    def _get():
        if "mod" not in _cache:
            _cache["mod"] = _get_module(filename)
        return _cache["mod"]

    return _get


_mod_01 = _lazy("01_fetch_naip.py")
_mod_02 = _lazy("02_ndvi_baseline.py")
_mod_03 = _lazy("03_label_generator.py")
_mod_04 = _lazy("04_eval.py")
_mod_05 = _lazy("05_export.py")


@click.command()
@click.option("--courses", type=click.Path(exists=True),
              help="CSV file: course_id, center_lat, center_lon")
@click.option("--experiment", type=str,
              help="Experiment name for tracking")
@click.option("--notes", type=str, default="",
              help="Notes for this experiment run")
@click.option("--limit", type=int, default=None,
              help="Max courses to process")
@click.option("--skip-fetch", is_flag=True,
              help="Skip NAIP tile fetching (use cached)")
@click.option("--skip-segment", is_flag=True,
              help="Skip segmentation (use existing masks)")
@click.option("--eval-only", is_flag=True,
              help="Only run evaluation (skip fetch + segment)")
@click.option("--export", "do_export", is_flag=True,
              help="Export GeoJSON for production use")
@click.option("--min-confidence", type=float, default=0.60,
              help="Min IoU confidence for export (default 0.60)")
@click.option("--leaderboard", is_flag=True,
              help="Print experiment leaderboard")
@click.option("--compare", nargs=2, type=str, default=None,
              help="Compare two experiments")
@click.option("--force", is_flag=True,
              help="Force re-process even if cached")
def main(
    courses, experiment, notes, limit, skip_fetch, skip_segment,
    eval_only, do_export, min_confidence, leaderboard, compare, force,
):
    """
    FairwayIQ Satellite Segmentation Pipeline.

    Karpathy method: measure → change one thing → measure again.
    """
    # Import here to avoid circular deps and allow --leaderboard without
    # loading heavy deps
    from utils.metrics import ExperimentTracker

    tracker = ExperimentTracker(EXPERIMENTS_DIR)

    # ── Quick commands (no courses needed) ─────────────────────────
    if leaderboard:
        print(tracker.print_leaderboard())
        return

    if compare:
        print(tracker.compare(compare[0], compare[1]))
        return

    # ── Eval-only mode ─────────────────────────────────────────────
    if eval_only:
        if not experiment:
            print("--eval-only requires --experiment name")
            sys.exit(1)

        mod_04 = _mod_04()
        config = mod_04.get_current_config()
        mod_04.evaluate_test_set(
            experiment_name=experiment,
            config=config,
            pred_dir=OUTPUT_DIR,
            label_dir=LABELS_DIR,
            test_set_path=TEST_SET_DIR / "test.json",
            notes=notes,
        )
        return

    # ── Full pipeline requires courses ─────────────────────────────
    if not courses:
        print("Provide --courses CSV, --eval-only, --leaderboard, "
              "or --compare")
        sys.exit(1)

    courses_path = Path(courses)
    start_time = time.time()

    print(f"\n{'='*60}")
    print(f"  FAIRWAYIQ SATELLITE SEGMENTATION PIPELINE")
    print(f"  Experiment: {experiment or 'unnamed'}")
    print(f"  Started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"{'='*60}\n")

    # ── Step 1: Fetch NAIP tiles ───────────────────────────────────
    if not skip_fetch and not eval_only:
        print("Step 1/4: Fetching NAIP tiles...")
        fetch_stats = _mod_01().fetch_batch(
            courses_path, NAIP_TILES_DIR, limit=limit, force=force,
        )
        print(f"  Fetch: {fetch_stats}\n")
    else:
        print("Step 1/4: Skipped (using cached tiles)\n")

    # ── Step 2: NDVI Segmentation ──────────────────────────────────
    if not skip_segment and not eval_only:
        print("Step 2/4: Running NDVI baseline segmentation...")
        seg_stats = _mod_02().segment_batch(NAIP_TILES_DIR, OUTPUT_DIR, limit=limit)
        print(f"  Segment: {seg_stats}\n")
    else:
        print("Step 2/4: Skipped (using existing masks)\n")

    # ── Step 3: Generate labels (if test set doesn't exist) ────────
    test_set_path = TEST_SET_DIR / "test.json"
    if not test_set_path.exists():
        print("Step 3/4: Generating ground truth labels from OSM...")
        split_stats = _mod_03().build_test_set(courses_path, NAIP_TILES_DIR, LABELS_DIR)
        print(f"  Labels: {split_stats}\n")
    else:
        print("Step 3/4: Skipped (test set already exists)\n")

    # ── Step 4: Evaluate ───────────────────────────────────────────
    if experiment:
        print("Step 4/4: Running evaluation...")
        mod_04 = _mod_04()

        config = mod_04.get_current_config()
        metrics = mod_04.evaluate_test_set(
            experiment_name=experiment,
            config=config,
            pred_dir=OUTPUT_DIR,
            label_dir=LABELS_DIR,
            test_set_path=test_set_path,
            notes=notes,
        )

        # Show leaderboard
        print(tracker.print_leaderboard())
    else:
        print("Step 4/4: Skipped (no --experiment name provided)\n")

    # ── Optional: Export GeoJSON ───────────────────────────────────
    if do_export:
        print(f"\nExporting GeoJSON (min confidence: {min_confidence})...")
        export_stats = _mod_05().export_batch(
            courses_path, OUTPUT_DIR, limit=limit,
        )
        print(f"  Export: {export_stats}")

    # ── Done ───────────────────────────────────────────────────────
    elapsed = time.time() - start_time
    print(f"\n{'='*60}")
    print(f"  Pipeline complete in {elapsed:.0f}s")
    print(f"{'='*60}\n")


if __name__ == "__main__":
    main()
