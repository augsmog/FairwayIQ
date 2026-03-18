"""
Step 04: Karpathy-Style Evaluation Loop.

THE MOST IMPORTANT FILE IN THE PIPELINE.

"If you only take one thing from this post, let it be this:
your evaluation is the most important piece of infrastructure."
— Andrej Karpathy, A Recipe for Training Neural Networks

This module:
  1. Loads predictions and ground truth for the held-out test set
  2. Computes per-class IoU, precision, recall, confusion matrix
  3. Logs results as an experiment with full config
  4. Generates a markdown report comparing to prior experiments
  5. Never lets you merge a change without measuring it

RULES (enforced by discipline, not code):
  - The test set is SACRED. 60 courses, chosen once, never changed.
  - Every experiment gets a name, a config dump, and a score.
  - If you didn't measure it, it didn't happen.
  - Compare every run to the baseline. If it's worse, revert.

Usage:
    python 04_eval.py --experiment "ndvi-baseline-v1" --notes "initial thresholds"
    python 04_eval.py --compare ndvi-baseline-v1 ndvi-tuned-v2
    python 04_eval.py --leaderboard
"""

import json
import sys
from pathlib import Path
from typing import Optional

import click
import numpy as np
from tqdm import tqdm

try:
    import rasterio
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
except ImportError:
    print("Missing deps. Run: pip install rasterio matplotlib")
    sys.exit(1)

from config import (
    TEST_SET_DIR,
    OUTPUT_DIR,
    LABELS_DIR,
    EXPERIMENTS_DIR,
    CLASSES,
)
from constants import CLASS_IDS, CLASS_NAMES, NUM_CLASSES
from utils.metrics import (
    iou_per_class,
    mean_iou,
    precision_recall_per_class,
    confusion_matrix,
    pixel_accuracy,
    ExperimentTracker,
)


def load_mask(path: Path) -> Optional[np.ndarray]:
    """Load a single-band class mask from GeoTIFF."""
    try:
        with rasterio.open(path) as src:
            return src.read(1)
    except Exception as e:
        print(f"  Warning: couldn't load {path}: {e}")
        return None


def evaluate_course(
    course_id: str,
    pred_dir: Path = OUTPUT_DIR,
    label_dir: Path = LABELS_DIR,
) -> Optional[dict]:
    """
    Evaluate predictions for a single course against ground truth.
    Returns per-class metrics dict or None if files missing.
    """
    pred_path = pred_dir / course_id / "mask.tif"
    label_path = label_dir / f"{course_id}_label.tif"

    if not pred_path.exists():
        return None
    if not label_path.exists():
        return None

    pred = load_mask(pred_path)
    truth = load_mask(label_path)

    if pred is None or truth is None:
        return None

    # Ensure same shape (crop to minimum if needed)
    min_h = min(pred.shape[0], truth.shape[0])
    min_w = min(pred.shape[1], truth.shape[1])
    pred = pred[:min_h, :min_w]
    truth = truth[:min_h, :min_w]

    # Compute metrics
    per_class = iou_per_class(pred, truth, NUM_CLASSES)
    pr = precision_recall_per_class(pred, truth, NUM_CLASSES)
    cm = confusion_matrix(pred, truth, NUM_CLASSES)
    acc = pixel_accuracy(pred, truth)

    # Convert to named classes
    named_iou = {}
    named_pr = {}
    for cls_id, name in CLASS_NAMES.items():
        if not np.isnan(per_class.get(cls_id, float("nan"))):
            named_iou[name] = per_class[cls_id]
            named_pr[name] = pr[cls_id]

    return {
        "course_id": course_id,
        "per_class_iou": named_iou,
        "mean_iou": mean_iou(per_class),
        "pixel_accuracy": acc,
        "precision_recall": named_pr,
        "confusion_matrix": cm.tolist(),
    }


def evaluate_test_set(
    experiment_name: str,
    config: dict,
    pred_dir: Path = OUTPUT_DIR,
    label_dir: Path = LABELS_DIR,
    test_set_path: Path = TEST_SET_DIR / "test.json",
    notes: str = "",
    save_visuals: bool = True,
) -> dict:
    """
    Evaluate all courses in the held-out test set.
    Logs the experiment and returns aggregate metrics.

    This is the function you call after every change.
    """
    if not test_set_path.exists():
        print(f"Test set not found at {test_set_path}")
        print("Run 03_label_generator.py --courses ... first to build it.")
        sys.exit(1)

    with open(test_set_path) as f:
        test_courses = json.load(f)

    print(f"\n{'='*60}")
    print(f"  EXPERIMENT: {experiment_name}")
    print(f"  Test set: {len(test_courses)} courses")
    print(f"{'='*60}\n")

    # Evaluate each course
    results = []
    for course_meta in tqdm(test_courses, desc="Evaluating"):
        course_id = course_meta["course_id"]
        result = evaluate_course(course_id, pred_dir, label_dir)
        if result:
            results.append(result)

    if not results:
        print("No courses could be evaluated. Check predictions exist.")
        return {}

    # Aggregate metrics
    all_iou = {}
    all_pr = {}
    for name in CLASS_NAMES.values():
        class_ious = [
            r["per_class_iou"][name]
            for r in results
            if name in r["per_class_iou"]
        ]
        if class_ious:
            all_iou[name] = float(np.mean(class_ious))

        class_precisions = [
            r["precision_recall"][name]["precision"]
            for r in results
            if name in r["precision_recall"]
            and not np.isnan(r["precision_recall"][name]["precision"])
        ]
        class_recalls = [
            r["precision_recall"][name]["recall"]
            for r in results
            if name in r["precision_recall"]
            and not np.isnan(r["precision_recall"][name]["recall"])
        ]
        if class_precisions:
            all_pr[name] = {
                "precision": float(np.mean(class_precisions)),
                "recall": float(np.mean(class_recalls)),
            }

    overall_mean_iou = float(np.mean(
        [v for v in all_iou.values() if not np.isnan(v)]
    )) if all_iou else 0.0

    overall_accuracy = float(np.mean(
        [r["pixel_accuracy"] for r in results]
    ))

    metrics = {
        "mean_iou": overall_mean_iou,
        "per_class_iou": all_iou,
        "pixel_accuracy": overall_accuracy,
        "precision_recall": all_pr,
        "num_courses_evaluated": len(results),
        "num_courses_total": len(test_courses),
        "per_course_results": [
            {
                "course_id": r["course_id"],
                "mean_iou": r["mean_iou"],
                "per_class_iou": r["per_class_iou"],
            }
            for r in results
        ],
    }

    # Print results table
    print(f"\n{'─'*50}")
    print(f"  RESULTS: {experiment_name}")
    print(f"{'─'*50}")
    print(f"  Courses evaluated: {len(results)}/{len(test_courses)}")
    print(f"  Overall pixel accuracy: {overall_accuracy:.4f}")
    print(f"  Mean IoU: {overall_mean_iou:.4f}")
    print(f"")
    print(f"  Per-class IoU:")
    for name in ["fairway", "green", "bunker", "water", "tee_box"]:
        iou_val = all_iou.get(name, float("nan"))
        bar = "█" * int(iou_val * 30) if not np.isnan(iou_val) else ""
        print(f"    {name:>10}: {iou_val:.4f}  {bar}")

    print(f"\n  Per-class Precision / Recall:")
    for name in ["fairway", "green", "bunker", "water", "tee_box"]:
        pr_val = all_pr.get(name, {})
        p = pr_val.get("precision", float("nan"))
        r = pr_val.get("recall", float("nan"))
        print(f"    {name:>10}: P={p:.3f}  R={r:.3f}")

    # Worst performing courses (for debugging)
    results.sort(key=lambda x: x["mean_iou"])
    print(f"\n  Bottom 5 courses (investigate these):")
    for r in results[:5]:
        print(f"    {r['course_id']}: IoU={r['mean_iou']:.4f}")

    print(f"{'─'*50}\n")

    # Log experiment
    tracker = ExperimentTracker(EXPERIMENTS_DIR)
    tracker.log_experiment(
        name=experiment_name,
        config=config,
        metrics=metrics,
        notes=notes,
    )

    # Save visual report if requested
    if save_visuals:
        _save_eval_visuals(experiment_name, metrics, results)

    return metrics


def _save_eval_visuals(
    experiment_name: str,
    metrics: dict,
    results: list,
):
    """Generate and save evaluation plots."""
    exp_dir = EXPERIMENTS_DIR / f"{experiment_name}_latest"
    exp_dir.mkdir(parents=True, exist_ok=True)

    # 1. Per-class IoU bar chart
    classes = ["fairway", "green", "bunker", "water", "tee_box"]
    ious = [metrics["per_class_iou"].get(c, 0) for c in classes]

    fig, ax = plt.subplots(figsize=(8, 4))
    bars = ax.bar(classes, ious, color=["#4CAF50", "#2196F3", "#FFC107",
                                        "#03A9F4", "#9C27B0"])
    ax.set_ylabel("IoU")
    ax.set_title(f"Per-Class IoU — {experiment_name}")
    ax.set_ylim(0, 1)
    ax.axhline(y=0.75, color="red", linestyle="--", alpha=0.5,
               label="Target (0.75)")
    ax.legend()

    for bar, iou in zip(bars, ious):
        ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.02,
                f"{iou:.3f}", ha="center", va="bottom", fontsize=10)

    plt.tight_layout()
    plt.savefig(exp_dir / "per_class_iou.png", dpi=150)
    plt.close()

    # 2. IoU distribution histogram across courses
    course_ious = [r["mean_iou"] for r in results]
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.hist(course_ious, bins=20, color="#4CAF50", edgecolor="black",
            alpha=0.7)
    ax.set_xlabel("Mean IoU")
    ax.set_ylabel("Number of Courses")
    ax.set_title(f"IoU Distribution — {experiment_name}")
    ax.axvline(x=np.mean(course_ious), color="red", linestyle="--",
               label=f"Mean: {np.mean(course_ious):.3f}")
    ax.legend()
    plt.tight_layout()
    plt.savefig(exp_dir / "iou_distribution.png", dpi=150)
    plt.close()

    print(f"  Visuals saved to {exp_dir}/")


def get_current_config() -> dict:
    """
    Snapshot the current pipeline config for experiment logging.
    This is what lets you reproduce any experiment.
    """
    from config import (
        NDVI_MAINTAINED_GRASS,
        NDVI_LIGHT_ROUGH,
        NDVI_BARE_GROUND,
        NDVI_WATER,
        MIN_GREEN_AREA_M2,
        MAX_GREEN_AREA_M2,
        MIN_FAIRWAY_AREA_M2,
        MIN_BUNKER_AREA_M2,
        MAX_BUNKER_AREA_M2,
        GREEN_COMPACTNESS_THRESHOLD,
        SIMPLIFY_TOLERANCE_M,
    )
    return {
        "model": "ndvi_baseline",
        "ndvi_maintained_grass": NDVI_MAINTAINED_GRASS,
        "ndvi_light_rough": NDVI_LIGHT_ROUGH,
        "ndvi_bare_ground": NDVI_BARE_GROUND,
        "ndvi_water": NDVI_WATER,
        "min_green_area_m2": MIN_GREEN_AREA_M2,
        "max_green_area_m2": MAX_GREEN_AREA_M2,
        "min_fairway_area_m2": MIN_FAIRWAY_AREA_M2,
        "min_bunker_area_m2": MIN_BUNKER_AREA_M2,
        "max_bunker_area_m2": MAX_BUNKER_AREA_M2,
        "green_compactness_threshold": GREEN_COMPACTNESS_THRESHOLD,
        "simplify_tolerance_m": SIMPLIFY_TOLERANCE_M,
    }


# ── CLI ────────────────────────────────────────────────────────────────

@click.command()
@click.option("--experiment", type=str,
              help="Experiment name (e.g., 'ndvi-baseline-v1')")
@click.option("--notes", type=str, default="",
              help="Notes for this experiment")
@click.option("--pred-dir", type=click.Path(), default=str(OUTPUT_DIR),
              help="Directory with prediction masks")
@click.option("--label-dir", type=click.Path(), default=str(LABELS_DIR),
              help="Directory with ground truth labels")
@click.option("--test-set", type=click.Path(),
              default=str(TEST_SET_DIR / "test.json"),
              help="Path to test set JSON")
@click.option("--compare", nargs=2, type=str, default=None,
              help="Compare two experiments: --compare exp1 exp2")
@click.option("--leaderboard", is_flag=True,
              help="Print the experiment leaderboard")
@click.option("--config-json", type=str, default=None,
              help="Custom config JSON (overrides auto-detected config)")
def main(experiment, notes, pred_dir, label_dir, test_set,
         compare, leaderboard, config_json):
    """Karpathy-style evaluation loop. Measure everything."""
    tracker = ExperimentTracker(EXPERIMENTS_DIR)

    if leaderboard:
        print(tracker.print_leaderboard())
        return

    if compare:
        print(tracker.compare(compare[0], compare[1]))
        return

    if not experiment:
        print("Provide --experiment name, --compare, or --leaderboard")
        sys.exit(1)

    config = json.loads(config_json) if config_json else get_current_config()

    evaluate_test_set(
        experiment_name=experiment,
        config=config,
        pred_dir=Path(pred_dir),
        label_dir=Path(label_dir),
        test_set_path=Path(test_set),
        notes=notes,
    )

    # Always show the leaderboard after an eval
    print(tracker.print_leaderboard())


if __name__ == "__main__":
    main()
