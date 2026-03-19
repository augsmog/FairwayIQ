"""
Evaluation metrics for segmentation quality.
Karpathy rule: your eval is the most important code in the project.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np


def iou_per_class(
    pred: np.ndarray,
    truth: np.ndarray,
    num_classes: int,
) -> dict[int, float]:
    """
    Compute IoU (intersection over union) for each class.
    Returns dict mapping class_id → IoU score (0.0–1.0).
    Classes not present in either pred or truth get NaN.
    """
    results = {}
    for cls in range(num_classes):
        pred_mask = pred == cls
        truth_mask = truth == cls

        intersection = np.logical_and(pred_mask, truth_mask).sum()
        union = np.logical_or(pred_mask, truth_mask).sum()

        if union == 0:
            results[cls] = float("nan")
        else:
            results[cls] = float(intersection / union)

    return results


def mean_iou(per_class: dict[int, float]) -> float:
    """Mean IoU, ignoring NaN classes (not present in ground truth)."""
    valid = [v for v in per_class.values() if not np.isnan(v)]
    if not valid:
        return 0.0
    return float(np.mean(valid))


def precision_recall_per_class(
    pred: np.ndarray,
    truth: np.ndarray,
    num_classes: int,
) -> dict[int, dict[str, float]]:
    """Precision and recall per class."""
    results = {}
    for cls in range(num_classes):
        pred_mask = pred == cls
        truth_mask = truth == cls

        tp = np.logical_and(pred_mask, truth_mask).sum()
        fp = np.logical_and(pred_mask, ~truth_mask).sum()
        fn = np.logical_and(~pred_mask, truth_mask).sum()

        precision = float(tp / (tp + fp)) if (tp + fp) > 0 else float("nan")
        recall = float(tp / (tp + fn)) if (tp + fn) > 0 else float("nan")

        results[cls] = {"precision": precision, "recall": recall}

    return results


def confusion_matrix(
    pred: np.ndarray,
    truth: np.ndarray,
    num_classes: int,
) -> np.ndarray:
    """
    NxN confusion matrix.
    Row = true class, column = predicted class.
    """
    cm = np.zeros((num_classes, num_classes), dtype=np.int64)
    for true_cls in range(num_classes):
        for pred_cls in range(num_classes):
            cm[true_cls, pred_cls] = np.logical_and(
                truth == true_cls, pred == pred_cls
            ).sum()
    return cm


def pixel_accuracy(pred: np.ndarray, truth: np.ndarray) -> float:
    """Overall pixel-level accuracy."""
    return float((pred == truth).sum() / pred.size)


class ExperimentTracker:
    """
    Karpathy-style experiment tracking.

    Every experiment gets logged with its config, metrics, and timestamp.
    The leaderboard is a JSON file sorted by mean IoU.
    No ML experiment framework needed — just a JSON file and discipline.
    """

    def __init__(self, experiments_dir: Path):
        self.experiments_dir = experiments_dir
        self.experiments_dir.mkdir(parents=True, exist_ok=True)
        self.leaderboard_path = experiments_dir / "leaderboard.json"

    def load_leaderboard(self) -> list[dict]:
        """Load the experiment leaderboard."""
        if self.leaderboard_path.exists():
            with open(self.leaderboard_path) as f:
                return json.load(f)
        return []

    def log_experiment(
        self,
        name: str,
        config: dict,
        metrics: dict,
        notes: str = "",
        sample_predictions: Optional[list[str]] = None,
    ) -> dict:
        """
        Log a completed experiment.
        Returns the experiment record.
        """
        timestamp = datetime.now(timezone.utc).isoformat()
        experiment_id = f"{name}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"

        record = {
            "id": experiment_id,
            "name": name,
            "timestamp": timestamp,
            "config": config,
            "metrics": metrics,
            "notes": notes,
        }

        # Save full experiment record
        exp_dir = self.experiments_dir / experiment_id
        exp_dir.mkdir(parents=True, exist_ok=True)
        with open(exp_dir / "experiment.json", "w") as f:
            json.dump(record, f, indent=2)

        if sample_predictions:
            with open(exp_dir / "sample_predictions.json", "w") as f:
                json.dump(sample_predictions, f, indent=2)

        # Update leaderboard
        leaderboard = self.load_leaderboard()
        leaderboard.append({
            "id": experiment_id,
            "name": name,
            "timestamp": timestamp,
            "mean_iou": metrics.get("mean_iou", 0.0),
            "fairway_iou": metrics.get("per_class_iou", {}).get("fairway", 0.0),
            "green_iou": metrics.get("per_class_iou", {}).get("green", 0.0),
            "notes": notes,
        })
        leaderboard.sort(key=lambda x: x["mean_iou"], reverse=True)

        with open(self.leaderboard_path, "w") as f:
            json.dump(leaderboard, f, indent=2)

        return record

    def compare(self, exp_id_a: str, exp_id_b: str) -> str:
        """Generate a markdown comparison of two experiments."""
        a_path = self.experiments_dir / exp_id_a / "experiment.json"
        b_path = self.experiments_dir / exp_id_b / "experiment.json"

        if not a_path.exists() or not b_path.exists():
            return "One or both experiments not found."

        with open(a_path) as f:
            a = json.load(f)
        with open(b_path) as f:
            b = json.load(f)

        lines = [
            f"# Experiment Comparison",
            f"",
            f"| Metric | {a['name']} | {b['name']} | Delta |",
            f"|--------|{'--' * 10}|{'--' * 10}|-------|",
        ]

        a_metrics = a.get("metrics", {})
        b_metrics = b.get("metrics", {})

        for key in ["mean_iou", "pixel_accuracy"]:
            av = a_metrics.get(key, 0)
            bv = b_metrics.get(key, 0)
            delta = bv - av
            sign = "+" if delta > 0 else ""
            lines.append(f"| {key} | {av:.4f} | {bv:.4f} | {sign}{delta:.4f} |")

        a_cls = a_metrics.get("per_class_iou", {})
        b_cls = b_metrics.get("per_class_iou", {})
        all_classes = set(list(a_cls.keys()) + list(b_cls.keys()))
        for cls in sorted(all_classes):
            av = a_cls.get(cls, 0)
            bv = b_cls.get(cls, 0)
            delta = bv - av
            sign = "+" if delta > 0 else ""
            lines.append(f"| {cls}_iou | {av:.4f} | {bv:.4f} | {sign}{delta:.4f} |")

        lines.append("")
        lines.append(f"**Config diff:**")
        a_cfg = a.get("config", {})
        b_cfg = b.get("config", {})
        all_keys = set(list(a_cfg.keys()) + list(b_cfg.keys()))
        for key in sorted(all_keys):
            if a_cfg.get(key) != b_cfg.get(key):
                lines.append(
                    f"- `{key}`: {a_cfg.get(key)} → {b_cfg.get(key)}"
                )

        return "\n".join(lines)

    def print_leaderboard(self, top_n: int = 10) -> str:
        """Print the top N experiments as markdown table."""
        lb = self.load_leaderboard()[:top_n]
        lines = [
            "# Experiment Leaderboard",
            "",
            "| Rank | Experiment | Mean IoU | Fairway | Green | Notes |",
            "|------|-----------|----------|---------|-------|-------|",
        ]
        for i, exp in enumerate(lb, 1):
            lines.append(
                f"| {i} | {exp['name']} | {exp['mean_iou']:.4f} | "
                f"{exp.get('fairway_iou', 0):.4f} | "
                f"{exp.get('green_iou', 0):.4f} | {exp.get('notes', '')} |"
            )
        return "\n".join(lines)
