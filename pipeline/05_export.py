"""
Step 05: Export predictions to CoursePolygons GeoJSON.

Converts raster class masks into the exact GeoJSON format consumed by
the existing course-packager.ts and lie-detection.ts.

Output matches the CoursePolygons type from packages/shared-types/course.ts:
{
  course_boundary: FeatureCollection,
  fairways: FeatureCollection,
  greens: FeatureCollection,
  bunkers: FeatureCollection,
  water: FeatureCollection,
  tee_boxes: FeatureCollection,
}

Usage:
    python 05_export.py --course-id pebble-beach
    python 05_export.py --all --output output/
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Optional

import click
import numpy as np
from tqdm import tqdm

try:
    import rasterio
    from rasterio.features import shapes
    from shapely.geometry import shape, mapping, Polygon, MultiPolygon
    from shapely.ops import unary_union
except ImportError:
    print("Missing deps. Run: pip install rasterio shapely")
    sys.exit(1)

from config import (
    OUTPUT_DIR,
    SIMPLIFY_TOLERANCE_M,
    SMOOTH_ITERATIONS,
    MIN_POLYGON_VERTICES,
    SILVER_PLUS_MIN_IOU,
    MIN_GREEN_AREA_M2,
    MAX_GREEN_AREA_M2,
)
from constants import CLASS_MAP
from utils.geo import (
    simplify_polygon,
    smooth_polygon,
    polygon_area_m2,
    polygon_compactness,
)


def _boundary_smoothness(poly: Polygon) -> float:
    """
    Measure how smooth a polygon boundary is.
    Returns a score from 0.0 (very jagged) to 1.0 (very smooth).

    Uses the ratio of the simplified perimeter to the original perimeter.
    A smooth boundary will have a ratio close to 1.0; a jagged raster
    staircase will have a much longer original perimeter relative to
    the simplified version.
    """
    if not isinstance(poly, Polygon) or poly.is_empty:
        return 0.5
    original_length = poly.length
    if original_length == 0:
        return 0.5
    simplified = poly.simplify(poly.length * 0.02, preserve_topology=True)
    ratio = simplified.length / original_length
    # Clamp to [0, 1] — ratio near 1.0 means smooth
    return float(min(max(ratio, 0.0), 1.0))


def _ndvi_strength_for_region(
    ndvi: np.ndarray,
    mask: np.ndarray,
    class_id: int,
    geom: Polygon,
    transform,
) -> float:
    """
    Measure how strongly differentiated the NDVI signal is for a polygon
    region compared to its immediate surroundings.
    Returns 0.0 (no differentiation) to 1.0 (strong differentiation).
    """
    try:
        from rasterio.features import rasterize as _rasterize

        h, w = ndvi.shape
        # Rasterize the polygon to a binary mask
        region_mask = _rasterize(
            [(mapping(geom), 1)],
            out_shape=(h, w),
            transform=transform,
            fill=0,
            dtype=np.uint8,
        ).astype(bool)

        if region_mask.sum() < 4:
            return 0.5

        inner_ndvi = ndvi[region_mask]

        # Build a surrounding ring by dilating the region mask
        from scipy.ndimage import binary_dilation
        dilated = binary_dilation(region_mask, iterations=5)
        ring = dilated & ~region_mask & (mask != class_id)

        if ring.sum() < 4:
            return 0.5

        outer_ndvi = ndvi[ring]

        # Strength = how different the means are relative to the spread
        diff = abs(float(np.mean(inner_ndvi)) - float(np.mean(outer_ndvi)))
        spread = float(np.std(np.concatenate([inner_ndvi, outer_ndvi]))) + 1e-6
        # Normalize: diff/spread > 1.0 is strong separation
        score = min(diff / spread, 2.0) / 2.0
        return float(score)
    except Exception:
        return 0.5


# Expected area ranges (sq meters) and counts per class for an 18-hole course
_AREA_RANGES = {
    "green": (500, 2000),
    "fairway": (1000, 20000),
    "bunker": (30, 1200),
    "water": (100, 50000),
    "tee_box": (80, 800),
}

_COUNT_RANGES = {
    "green": (15, 25),
    "fairway": (10, 30),
    "bunker": (15, 80),
    "water": (1, 15),
    "tee_box": (15, 40),
}


def _area_confidence(area_m2: float, class_name: str) -> float:
    """Score how reasonable the feature area is for its class (0.0-1.0)."""
    lo, hi = _AREA_RANGES.get(class_name, (10, 100000))
    if lo <= area_m2 <= hi:
        return 1.0
    # Penalize proportionally to how far outside the range
    if area_m2 < lo:
        return max(area_m2 / lo, 0.1)
    # area_m2 > hi
    return max(hi / area_m2, 0.1)


def _count_confidence(count: int, class_name: str) -> float:
    """Score how reasonable the feature count is for its class (0.0-1.0)."""
    lo, hi = _COUNT_RANGES.get(class_name, (1, 100))
    if lo <= count <= hi:
        return 1.0
    if count < lo:
        return max(count / lo, 0.1) if lo > 0 else 0.1
    return max(hi / count, 0.1)


def compute_feature_confidence(
    feature: dict,
    class_name: str,
    class_count: int,
    ndvi: np.ndarray | None,
    mask: np.ndarray | None,
    class_id: int,
    transform,
) -> float:
    """
    Compute a confidence score (0.0-1.0) for a single GeoJSON feature.

    Factors:
      - Area consistency: is the feature a reasonable size for its class?
      - Count reasonableness: does the course have a plausible number of
        features of this class?
      - Boundary smoothness: jagged boundaries indicate noisy segmentation.
      - NDVI strength: how clearly differentiated is this feature from
        surrounding terrain?
    """
    props = feature["properties"]
    area_m2 = props.get("area_m2", 0)
    compactness = props.get("compactness", 0)

    # 1. Area consistency (weight: 0.30)
    area_score = _area_confidence(area_m2, class_name)

    # 2. Count reasonableness (weight: 0.20)
    count_score = _count_confidence(class_count, class_name)

    # 3. Boundary smoothness (weight: 0.20)
    try:
        geom = shape(feature["geometry"])
        if isinstance(geom, Polygon):
            smooth_score = _boundary_smoothness(geom)
        elif isinstance(geom, MultiPolygon):
            scores = [_boundary_smoothness(p) for p in geom.geoms]
            smooth_score = float(np.mean(scores)) if scores else 0.5
        else:
            smooth_score = 0.5
    except Exception:
        smooth_score = 0.5

    # 4. NDVI strength (weight: 0.30)
    ndvi_score = 0.5
    if ndvi is not None and mask is not None:
        try:
            geom = shape(feature["geometry"])
            if isinstance(geom, MultiPolygon):
                geom = max(geom.geoms, key=lambda g: g.area)
            if isinstance(geom, Polygon):
                ndvi_score = _ndvi_strength_for_region(
                    ndvi, mask, class_id, geom, transform,
                )
        except Exception:
            ndvi_score = 0.5

    confidence = (
        0.30 * area_score
        + 0.20 * count_score
        + 0.20 * smooth_score
        + 0.30 * ndvi_score
    )
    return round(min(max(confidence, 0.0), 1.0), 3)


def mask_to_polygons(
    mask_path: Path,
    center_lat: float,
    ndvi_path: Path | None = None,
) -> dict[str, list[dict]]:
    """
    Convert a raster class mask to GeoJSON polygons per class.
    Returns dict mapping class name -> list of GeoJSON Feature dicts.

    If ndvi_path is provided, NDVI data is used for confidence scoring.
    """
    with rasterio.open(mask_path) as src:
        mask = src.read(1)
        transform = src.transform

    # Optionally load NDVI for confidence scoring
    ndvi = None
    if ndvi_path and ndvi_path.exists():
        try:
            with rasterio.open(ndvi_path) as ndvi_src:
                ndvi = ndvi_src.read(1).astype(np.float32)
        except Exception:
            ndvi = None

    all_features = {}

    for class_id, class_name in CLASS_MAP.items():
        binary = (mask == class_id).astype(np.uint8)

        if binary.sum() == 0:
            all_features[class_name] = []
            continue

        features = []
        for geom_dict, value in shapes(binary, transform=transform):
            if value != 1:
                continue

            poly = shape(geom_dict)
            if not poly.is_valid:
                poly = poly.buffer(0)
            if not poly.is_valid or poly.is_empty:
                continue

            # Simplify to reduce vertex count
            poly = simplify_polygon(poly, SIMPLIFY_TOLERANCE_M, center_lat)

            # Smooth to remove pixel staircase artifacts
            if isinstance(poly, Polygon):
                poly = smooth_polygon(poly, SMOOTH_ITERATIONS)
            elif isinstance(poly, MultiPolygon):
                smoothed = [smooth_polygon(p, SMOOTH_ITERATIONS)
                            for p in poly.geoms]
                poly = MultiPolygon(smoothed)

            if not poly.is_valid:
                poly = poly.buffer(0)

            # Skip tiny/degenerate polygons
            if isinstance(poly, Polygon):
                if len(poly.exterior.coords) < MIN_POLYGON_VERTICES:
                    continue
            elif isinstance(poly, MultiPolygon):
                poly = MultiPolygon([
                    p for p in poly.geoms
                    if len(p.exterior.coords) >= MIN_POLYGON_VERTICES
                ])
                if poly.is_empty:
                    continue

            area = polygon_area_m2(
                poly if isinstance(poly, Polygon) else list(poly.geoms)[0],
                center_lat,
            )

            feature = {
                "type": "Feature",
                "properties": {
                    "class": class_name,
                    "area_m2": round(area, 1),
                    "source": "satellite-ml",
                    "compactness": round(
                        polygon_compactness(poly)
                        if isinstance(poly, Polygon) else 0, 3
                    ),
                },
                "geometry": mapping(poly),
            }
            features.append(feature)

        # Compute confidence for each feature now that we know the count
        class_count = len(features)
        for feat in features:
            feat["properties"]["confidence"] = compute_feature_confidence(
                feat, class_name, class_count,
                ndvi, mask, class_id, transform,
            )

        all_features[class_name] = features

    return all_features


def build_course_boundary(
    features: dict[str, list[dict]],
    center_lat: float,
) -> list[dict]:
    """
    Compute a course boundary by taking the convex hull of all features.
    This is a rough approximation — OSM boundary is preferred when available.
    """
    all_geoms = []
    for class_features in features.values():
        for feat in class_features:
            geom = shape(feat["geometry"])
            if geom.is_valid:
                all_geoms.append(geom)

    if not all_geoms:
        return []

    merged = unary_union(all_geoms)
    hull = merged.convex_hull

    # Add some buffer (~30m) to include rough areas
    buffer_deg = 30 / (111_320 * abs(np.cos(np.radians(center_lat))))
    boundary = hull.buffer(buffer_deg)

    if not boundary.is_valid or boundary.is_empty:
        return []

    return [{
        "type": "Feature",
        "properties": {
            "class": "course_boundary",
            "source": "satellite-ml",
        },
        "geometry": mapping(boundary),
    }]


def export_course_polygons(
    course_id: str,
    center_lat: float,
    center_lon: float,
    mask_dir: Path = OUTPUT_DIR,
    output_dir: Optional[Path] = None,
) -> Optional[Path]:
    """
    Export a single course's predictions to CoursePolygons GeoJSON.
    Returns path to the output file, or None on failure.
    """
    mask_path = mask_dir / course_id / "mask.tif"
    if not mask_path.exists():
        print(f"  No mask found for {course_id}")
        return None

    if output_dir is None:
        output_dir = mask_dir / course_id

    # Check for NDVI raster (saved by 02_ndvi_baseline with --save-ndvi)
    ndvi_path = mask_dir / course_id / "ndvi.tif"

    # Vectorize mask with confidence scoring
    features = mask_to_polygons(mask_path, center_lat, ndvi_path)

    # Build course boundary
    boundary_features = build_course_boundary(features, center_lat)

    # Compute mean confidence across all features
    all_confidences = []
    for class_features in features.values():
        for feat in class_features:
            conf = feat["properties"].get("confidence")
            if conf is not None:
                all_confidences.append(conf)
    mean_conf = float(np.mean(all_confidences)) if all_confidences else 0.0

    # Assemble CoursePolygons structure
    # This MUST match packages/shared-types/course.ts CoursePolygons
    course_polygons = {
        "metadata": {
            "course_id": course_id,
            "center_lat": center_lat,
            "center_lon": center_lon,
            "mean_confidence": round(mean_conf, 3),
            "source": "satellite-ml",
        },
        "course_boundary": {
            "type": "FeatureCollection",
            "features": boundary_features,
        },
        "fairways": {
            "type": "FeatureCollection",
            "features": features.get("fairway", []),
        },
        "greens": {
            "type": "FeatureCollection",
            "features": features.get("green", []),
        },
        "bunkers": {
            "type": "FeatureCollection",
            "features": features.get("bunker", []),
        },
        "water": {
            "type": "FeatureCollection",
            "features": features.get("water", []),
        },
        "tee_boxes": {
            "type": "FeatureCollection",
            "features": features.get("tee_box", []),
        },
    }

    # Write output
    output_dir.mkdir(parents=True, exist_ok=True)
    output_path = output_dir / "polygons.geojson"

    with open(output_path, "w") as f:
        json.dump(course_polygons, f)

    # Summary
    total_features = sum(
        len(fc["features"])
        for key, fc in course_polygons.items()
        if key != "metadata" and isinstance(fc, dict) and "features" in fc
    )
    size_kb = output_path.stat().st_size / 1024

    print(f"  {course_id}: {total_features} features, {size_kb:.0f} KB, "
          f"confidence={mean_conf:.3f}")

    # Feature breakdown
    for key, fc in course_polygons.items():
        if key == "metadata":
            continue
        if fc["features"]:
            print(f"    {key}: {len(fc['features'])}")

    return output_path


def export_batch(
    courses_csv: Path,
    mask_dir: Path = OUTPUT_DIR,
    output_dir: Optional[Path] = None,
    limit: Optional[int] = None,
) -> dict:
    """
    Export GeoJSON for all courses that have prediction masks.
    Returns stats dict.
    """
    import csv

    courses = []
    with open(courses_csv) as f:
        reader = csv.DictReader(f)
        for row in reader:
            courses.append({
                "course_id": row["course_id"],
                "center_lat": float(row["center_lat"]),
                "center_lon": float(row["center_lon"]),
            })

    if limit:
        courses = courses[:limit]

    print(f"Exporting GeoJSON for {len(courses)} courses...")
    stats = {"exported": 0, "skipped": 0, "failed": 0}

    for course in tqdm(courses, desc="Exporting"):
        course_mask = mask_dir / course["course_id"] / "mask.tif"
        if not course_mask.exists():
            stats["skipped"] += 1
            continue

        result = export_course_polygons(
            course["course_id"],
            course["center_lat"],
            course["center_lon"],
            mask_dir,
            output_dir / course["course_id"] if output_dir else None,
        )

        if result:
            stats["exported"] += 1
        else:
            stats["failed"] += 1

    print(f"\nDone: {stats['exported']} exported, "
          f"{stats['skipped']} skipped, {stats['failed']} failed")
    return stats


# ── CLI ────────────────────────────────────────────────────────────────

@click.command()
@click.option("--course-id", type=str, help="Single course to export")
@click.option("--lat", type=float, help="Course center latitude")
@click.option("--lon", type=float, help="Course center longitude")
@click.option("--courses", type=click.Path(exists=True),
              help="CSV for batch export")
@click.option("--mask-dir", type=click.Path(), default=str(OUTPUT_DIR))
@click.option("--output", type=click.Path(), default=None)
@click.option("--limit", type=int, default=None)
def main(course_id, lat, lon, courses, mask_dir, output, limit):
    """Export prediction masks to CoursePolygons GeoJSON."""
    mask_dir = Path(mask_dir)

    if courses:
        out = Path(output) if output else None
        export_batch(Path(courses), mask_dir, out, limit)
    elif course_id and lat is not None and lon is not None:
        out = Path(output) if output else None
        result = export_course_polygons(
            course_id, lat, lon, mask_dir, out
        )
        if result:
            print(f"\n✓ GeoJSON saved to {result}")
    else:
        print("Provide --courses CSV or --course-id with --lat/--lon")
        sys.exit(1)


if __name__ == "__main__":
    main()
