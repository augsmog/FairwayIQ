"""
Step 03: Ground Truth Label Generator.

Creates pixel-level training labels by rasterizing OSM golf polygons
onto the NAIP tile grid. These labels are what we evaluate against.

Sources (priority order):
  1. OSM detailed polygons (golf=fairway, green, bunker, tee, water)
  2. Mapbox visual tiles (for human spot-check, not auto-labels)

Karpathy Step 1 continued: "Understand your labels before training."
Noisy labels = noisy model. We only use courses with detailed OSM data
as ground truth — about 300 US courses qualify.

Usage:
    python 03_label_generator.py --tile data/naip_tiles/course.tif
    python 03_label_generator.py --tiles-dir data/naip_tiles/ --output data/labels/
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Optional

import click
import numpy as np
import requests
from tqdm import tqdm

try:
    import rasterio
    from rasterio.features import rasterize
    from shapely.geometry import shape, mapping, Polygon, MultiPolygon
except ImportError:
    print("Missing deps. Run: pip install rasterio shapely")
    sys.exit(1)

from config import (
    LABELS_DIR,
    NAIP_TILES_DIR,
    TEST_SET_DIR,
    OVERPASS_DELAY_S,
    MAPBOX_ACCESS_TOKEN,
    MAPBOX_ZOOM,
)
from constants import (
    CLASS_NAMES,
    CLASS_BACKGROUND,
    CLASS_FAIRWAY,
    CLASS_GREEN,
    CLASS_BUNKER,
    CLASS_WATER,
    CLASS_TEE_BOX,
)


def fetch_osm_golf_polygons(
    center_lat: float,
    center_lon: float,
    radius_m: int = 1500,
) -> dict[str, list]:
    """
    Fetch detailed golf feature polygons from OpenStreetMap via Overpass.
    Returns dict mapping class name → list of Shapely geometries.
    """
    # Build Overpass query for golf features within bounding box
    lat_offset = radius_m / 111_320
    lon_offset = radius_m / (111_320 * abs(np.cos(np.radians(center_lat))))

    south = center_lat - lat_offset
    north = center_lat + lat_offset
    west = center_lon - lon_offset
    east = center_lon + lon_offset
    bbox = f"{south},{west},{north},{east}"

    query = f"""
    [out:json][timeout:25];
    (
      way["golf"="fairway"]({bbox});
      way["golf"="green"]({bbox});
      way["golf"="putting_green"]({bbox});
      way["golf"="bunker"]({bbox});
      way["golf"="tee"]({bbox});
      way["natural"="sand"]["golf"="bunker"]({bbox});
      way["natural"="water"]({bbox});
      way["water"~"."]({bbox});
      relation["natural"="water"]({bbox});
      relation["golf"="fairway"]({bbox});
    );
    out body;
    >;
    out skel qt;
    """

    overpass_servers = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ]

    data = None
    for server_url in overpass_servers:
        for attempt in range(3):
            try:
                resp = requests.post(server_url, data={"data": query}, timeout=60)
                resp.raise_for_status()
                data = resp.json()
                break
            except (requests.exceptions.RequestException, ValueError) as e:
                wait = (attempt + 1) * 5
                print(f"  Overpass {server_url} attempt {attempt+1} failed: {e}. Retry in {wait}s...")
                import time
                time.sleep(wait)
        if data is not None:
            break

    if data is None:
        print(f"  All Overpass servers failed for bbox {bbox}")
        return {"fairway": [], "green": [], "bunker": [], "water": [], "tee_box": []}

    # Parse OSM elements into geometries
    nodes = {}
    ways = {}

    for elem in data.get("elements", []):
        if elem["type"] == "node":
            nodes[elem["id"]] = (elem["lon"], elem["lat"])
        elif elem["type"] == "way":
            ways[elem["id"]] = elem

    result = {
        "fairway": [],
        "green": [],
        "bunker": [],
        "water": [],
        "tee_box": [],
    }

    for way_id, way in ways.items():
        tags = way.get("tags", {})
        node_ids = way.get("nodes", [])

        # Build polygon from node coordinates
        coords = []
        for nid in node_ids:
            if nid in nodes:
                coords.append(nodes[nid])

        if len(coords) < 3:
            continue

        # Close the polygon if needed
        if coords[0] != coords[-1]:
            coords.append(coords[0])

        try:
            poly = Polygon(coords)
            if not poly.is_valid:
                poly = poly.buffer(0)  # Fix self-intersections
            if not poly.is_valid or poly.is_empty:
                continue
        except Exception:
            continue

        golf_tag = tags.get("golf", "")
        natural_tag = tags.get("natural", "")

        if golf_tag == "fairway":
            result["fairway"].append(poly)
        elif golf_tag in ("green", "putting_green"):
            result["green"].append(poly)
        elif golf_tag == "bunker" or (natural_tag == "sand" and golf_tag):
            result["bunker"].append(poly)
        elif golf_tag == "tee":
            result["tee_box"].append(poly)
        elif natural_tag == "water" or "water" in tags:
            result["water"].append(poly)

    return result


def assess_osm_quality(polygons: dict[str, list]) -> dict:
    """
    Assess whether a course's OSM data is detailed enough for ground truth.
    Returns quality assessment with total feature counts and a grade.
    """
    counts = {k: len(v) for k, v in polygons.items()}
    total = sum(counts.values())

    # A well-mapped course should have:
    # - At least 9 fairways (regulation course)
    # - At least 9 greens
    # - Some bunkers
    grade = "unusable"
    if counts["fairway"] >= 9 and counts["green"] >= 9:
        grade = "gold"  # Full detail — excellent ground truth
    elif counts["fairway"] >= 5 and counts["green"] >= 5:
        grade = "silver"  # Partial — usable for training
    elif counts["fairway"] >= 1 or counts["green"] >= 1:
        grade = "bronze"  # Minimal — use cautiously
    else:
        grade = "unusable"

    return {
        "counts": counts,
        "total_features": total,
        "grade": grade,
    }


def rasterize_labels(
    polygons: dict[str, list],
    tile_path: Path,
) -> Optional[np.ndarray]:
    """
    Rasterize OSM polygons onto the NAIP tile grid to create
    pixel-level ground truth labels.

    OSM polygons are in WGS84 (EPSG:4326) but NAIP tiles use projected CRS
    (UTM / state plane). We reproject polygons to match the tile CRS before
    rasterizing.

    Returns a class mask array matching the tile dimensions.
    """
    from pyproj import Transformer
    from shapely.ops import transform as shapely_transform

    with rasterio.open(tile_path) as src:
        tile_transform = src.transform
        width = src.width
        height = src.height
        tile_crs = src.crs

    # Set up reprojection from WGS84 to tile CRS
    transformer = Transformer.from_crs("EPSG:4326", tile_crs, always_xy=True)

    def reproject_geom(geom):
        return shapely_transform(transformer.transform, geom)

    # Initialize with background
    mask = np.zeros((height, width), dtype=np.uint8)

    # Rasterize in priority order (later classes overwrite earlier)
    # Water first (lowest priority), then fairway, tee, bunker, green
    class_map = [
        ("water", CLASS_WATER),
        ("fairway", CLASS_FAIRWAY),
        ("tee_box", CLASS_TEE_BOX),
        ("bunker", CLASS_BUNKER),
        ("green", CLASS_GREEN),
    ]

    total_polys = 0
    for class_name, class_id in class_map:
        geoms = polygons.get(class_name, [])
        if not geoms:
            continue

        # Reproject each polygon from WGS84 to tile CRS
        projected_geoms = []
        for g in geoms:
            try:
                pg = reproject_geom(g)
                if pg.is_valid and not pg.is_empty:
                    projected_geoms.append(pg)
            except Exception:
                continue

        if not projected_geoms:
            continue

        total_polys += len(projected_geoms)
        shapes_list = [(mapping(g), class_id) for g in projected_geoms]
        try:
            class_mask = rasterize(
                shapes_list,
                out_shape=(height, width),
                transform=tile_transform,
                fill=0,
                dtype=np.uint8,
            )
            # Only overwrite where this class is present
            mask[class_mask > 0] = class_mask[class_mask > 0]
        except Exception as e:
            print(f"  Warning: rasterize failed for {class_name}: {e}")

    if total_polys == 0:
        print(f"  Warning: no polygons successfully reprojected")

    return mask


def generate_label(
    course_id: str,
    center_lat: float,
    center_lon: float,
    tile_path: Path,
    output_dir: Path = LABELS_DIR,
    force: bool = False,
) -> Optional[dict]:
    """
    Generate ground truth label for a single course.
    Returns quality assessment dict, or None on failure.
    """
    label_path = output_dir / f"{course_id}_label.tif"
    meta_path = output_dir / f"{course_id}_meta.json"

    if label_path.exists() and meta_path.exists() and not force:
        with open(meta_path) as f:
            return json.load(f)

    # Fetch OSM polygons
    polygons = fetch_osm_golf_polygons(center_lat, center_lon)
    quality = assess_osm_quality(polygons)

    if quality["grade"] == "unusable":
        return {"course_id": course_id, "quality": quality, "usable": False}

    # Rasterize onto NAIP grid
    mask = rasterize_labels(polygons, tile_path)
    if mask is None:
        return {"course_id": course_id, "quality": quality, "usable": False}

    # Save label mask
    output_dir.mkdir(parents=True, exist_ok=True)
    with rasterio.open(tile_path) as src:
        profile = src.profile.copy()

    profile.update(count=1, dtype="uint8", compress="lzw", nodata=255)

    with rasterio.open(label_path, "w", **profile) as dst:
        dst.write(mask, 1)

    # Save metadata
    meta = {
        "course_id": course_id,
        "center_lat": center_lat,
        "center_lon": center_lon,
        "quality": quality,
        "usable": quality["grade"] in ("gold", "silver"),
        "label_path": str(label_path),
    }

    with open(meta_path, "w") as f:
        json.dump(meta, f, indent=2)

    # Log class distribution
    unique, counts = np.unique(mask, return_counts=True)
    total = mask.size
    print(f"  {course_id} labels ({quality['grade']}):")
    for cls_id, count in zip(unique, counts):
        name = CLASS_NAMES.get(cls_id, f"class_{cls_id}")
        pct = 100 * count / total
        print(f"    {name}: {pct:.1f}%")

    return meta


def build_test_set(
    courses_csv: Path,
    tiles_dir: Path = NAIP_TILES_DIR,
    labels_dir: Path = LABELS_DIR,
    test_set_dir: Path = TEST_SET_DIR,
    max_test: int = 60,
    max_val: int = 30,
) -> dict:
    """
    Build train/validation/test splits from courses with OSM labels.

    1. Fetch OSM polygons for all courses that have NAIP tiles
    2. Assess quality — keep only Gold/Silver
    3. Split: 60 test (held-out FOREVER), 30 validation, rest training

    Returns split info dict.
    """
    import csv

    courses = []
    with open(courses_csv) as f:
        reader = csv.DictReader(f)
        for row in reader:
            cid = row["course_id"]
            tile = tiles_dir / f"{cid}.tif"
            if tile.exists():
                courses.append({
                    "course_id": cid,
                    "center_lat": float(row["center_lat"]),
                    "center_lon": float(row["center_lon"]),
                    "tile_path": tile,
                })

    print(f"Generating labels for {len(courses)} courses with NAIP tiles...")

    usable = []
    for course in tqdm(courses, desc="Generating labels"):
        meta = generate_label(
            course["course_id"],
            course["center_lat"],
            course["center_lon"],
            course["tile_path"],
            labels_dir,
        )
        if meta and meta.get("usable"):
            usable.append(meta)
        time.sleep(OVERPASS_DELAY_S)  # Respect Overpass rate limits

    print(f"\n{len(usable)} courses with usable OSM labels")

    # Shuffle deterministically and split
    rng = np.random.RandomState(42)  # Fixed seed for reproducibility
    rng.shuffle(usable)

    test = usable[:max_test]
    val = usable[max_test : max_test + max_val]
    train = usable[max_test + max_val :]

    # Save splits
    test_set_dir.mkdir(parents=True, exist_ok=True)
    splits = {"test": test, "validation": val, "train": train}

    for split_name, split_data in splits.items():
        split_path = test_set_dir / f"{split_name}.json"
        with open(split_path, "w") as f:
            json.dump(split_data, f, indent=2)
        print(f"  {split_name}: {len(split_data)} courses → {split_path}")

    return {
        "total_usable": len(usable),
        "test": len(test),
        "validation": len(val),
        "train": len(train),
    }


# ── CLI ────────────────────────────────────────────────────────────────

@click.command()
@click.option("--tile", type=click.Path(exists=True),
              help="Single NAIP tile to generate label for")
@click.option("--lat", type=float, help="Course center latitude")
@click.option("--lon", type=float, help="Course center longitude")
@click.option("--course-id", type=str, default="test_course")
@click.option("--courses", type=click.Path(exists=True),
              help="CSV for building full train/test split")
@click.option("--tiles-dir", type=click.Path(exists=True),
              default=str(NAIP_TILES_DIR))
@click.option("--output", type=click.Path(), default=str(LABELS_DIR))
@click.option("--force", is_flag=True)
def main(tile, lat, lon, course_id, courses, tiles_dir, output, force):
    """Generate ground truth labels from OSM golf polygons."""
    output_dir = Path(output)

    if courses:
        build_test_set(
            Path(courses),
            Path(tiles_dir),
            output_dir,
        )
    elif tile and lat is not None and lon is not None:
        meta = generate_label(
            course_id, lat, lon, Path(tile), output_dir, force
        )
        if meta:
            print(f"\n{'✓' if meta.get('usable') else '✗'} "
                  f"Quality: {meta['quality']['grade']}")
            print(json.dumps(meta["quality"]["counts"], indent=2))
    else:
        print("Provide --courses CSV or --tile with --lat/--lon.")
        sys.exit(1)


if __name__ == "__main__":
    main()
