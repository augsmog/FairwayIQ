"""
Step 02: NDVI Baseline Segmenter.

The DUMBEST MODEL THAT COULD POSSIBLY WORK.

Karpathy Step 2: "Set up end-to-end training + evaluation skeleton,
get a dumb baseline working, then measure it."

This uses zero ML — pure spectral analysis + spatial heuristics:
  1. Compute NDVI from NIR and Red bands
  2. Threshold into vegetation classes
  3. Use connected components + shape analysis to classify features
  4. Output a per-pixel class mask

If this gets >50% IoU on fairways, the spectral signal is strong and ML
will push it higher. If it gets <30%, we have a data problem.

Usage:
    python 02_ndvi_baseline.py --tile data/naip_tiles/pebble-beach.tif
    python 02_ndvi_baseline.py --tiles-dir data/naip_tiles/ --output output/
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Optional

import click
import numpy as np
from tqdm import tqdm

try:
    import rasterio
    from scipy import ndimage
    from skimage import measure, morphology
except ImportError:
    print("Missing deps. Run: pip install rasterio scipy scikit-image")
    sys.exit(1)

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
    MIN_WATER_AREA_M2,
    GREEN_COMPACTNESS_THRESHOLD,
    OUTPUT_DIR,
    NAIP_TILES_DIR,
)
from constants import (
    CLASS_IDS,
    CLASS_NAMES,
    CLASS_BACKGROUND,
    CLASS_FAIRWAY,
    CLASS_GREEN,
    CLASS_BUNKER,
    CLASS_WATER,
    CLASS_TEE_BOX,
    NUM_CLASSES,
)


def compute_ndvi(tile_path: Path) -> tuple[np.ndarray, dict]:
    """
    Compute NDVI from a 4-band NAIP tile (R, G, B, NIR).
    Returns (ndvi_array, metadata_dict).

    NDVI = (NIR - Red) / (NIR + Red)
    Range: -1.0 (water) to +1.0 (dense vegetation)
    """
    with rasterio.open(tile_path) as src:
        red = src.read(1).astype(np.float32)
        nir = src.read(4).astype(np.float32)
        meta = {
            "transform": src.transform,
            "crs": src.crs,
            "width": src.width,
            "height": src.height,
            "bounds": src.bounds,
        }

    # Avoid division by zero
    denominator = nir + red
    denominator[denominator == 0] = 1e-10
    ndvi = (nir - red) / denominator

    return ndvi, meta


def ndvi_to_class_mask(
    ndvi: np.ndarray,
    pixel_size_m: float,
    hole_greens: Optional[list[tuple[int, int]]] = None,
) -> np.ndarray:
    """
    Convert NDVI array to a per-pixel class mask using thresholds
    and spatial heuristics.

    Args:
        ndvi: 2D NDVI array
        pixel_size_m: meters per pixel
        hole_greens: optional list of (row, col) pixel coords for known
                     green center positions (from course data)
    """
    h, w = ndvi.shape
    pixel_area_m2 = pixel_size_m ** 2

    # ── Step 1: Threshold NDVI into raw categories ─────────────────
    mask = np.full((h, w), CLASS_BACKGROUND, dtype=np.uint8)

    # Water: very low NDVI (reflective surface)
    water_mask = ndvi < NDVI_WATER
    mask[water_mask] = CLASS_WATER

    # Bare ground / sand: low NDVI but above water
    bare_mask = (ndvi >= NDVI_WATER) & (ndvi < NDVI_BARE_GROUND)
    # (stays background initially — bunkers extracted by shape below)

    # Maintained grass: high NDVI = mowed turf
    maintained_mask = ndvi >= NDVI_MAINTAINED_GRASS

    # ── Step 2: Connected component analysis on maintained grass ───
    # Label connected regions of maintained grass
    labeled, num_features = ndimage.label(maintained_mask)

    # Compute properties of each region
    regions = measure.regionprops(labeled)

    for region in regions:
        area_m2 = region.area * pixel_area_m2
        # Compactness: 4π·area / perimeter²
        if region.perimeter > 0:
            compactness = (4 * np.pi * region.area) / (region.perimeter ** 2)
        else:
            compactness = 0

        region_mask = labeled == region.label

        # ── Classify greens ────────────────────────────────────────
        # Greens: compact, correct size range
        if (
            MIN_GREEN_AREA_M2 <= area_m2 <= MAX_GREEN_AREA_M2
            and compactness >= GREEN_COMPACTNESS_THRESHOLD
        ):
            # If we have known green positions, check proximity
            if hole_greens:
                cy, cx = region.centroid
                near_known = any(
                    ((cy - gy) ** 2 + (cx - gx) ** 2) ** 0.5
                    < (50 / pixel_size_m)  # within 50m
                    for gy, gx in hole_greens
                )
                if near_known:
                    mask[region_mask] = CLASS_GREEN
                    continue

            # Without known positions: classify by shape alone
            # High compactness + right size = probable green
            if compactness >= 0.5:
                mask[region_mask] = CLASS_GREEN
                continue

        # ── Classify fairways ──────────────────────────────────────
        # Fairways: elongated, large maintained grass areas
        if area_m2 >= MIN_FAIRWAY_AREA_M2 and compactness < 0.35:
            mask[region_mask] = CLASS_FAIRWAY
            continue

        # Medium areas with moderate compactness could be tee boxes
        if 80 <= area_m2 <= 800 and compactness >= 0.3:
            mask[region_mask] = CLASS_TEE_BOX
            continue

        # Large maintained areas that aren't elongated: still fairway
        if area_m2 >= MIN_FAIRWAY_AREA_M2:
            mask[region_mask] = CLASS_FAIRWAY

    # ── Step 3: Extract bunkers from bare ground ───────────────────
    bare_labeled, _ = ndimage.label(bare_mask)
    bare_regions = measure.regionprops(bare_labeled)

    for region in bare_regions:
        area_m2 = region.area * pixel_area_m2
        if MIN_BUNKER_AREA_M2 <= area_m2 <= MAX_BUNKER_AREA_M2:
            # Bunkers are typically adjacent to fairways or greens
            region_mask = bare_labeled == region.label
            # Check if any neighboring pixels are fairway or green
            dilated = morphology.binary_dilation(
                region_mask, morphology.disk(3)
            )
            neighbor_classes = mask[dilated & ~region_mask]
            if np.any(
                (neighbor_classes == CLASS_FAIRWAY)
                | (neighbor_classes == CLASS_GREEN)
            ):
                mask[region_mask] = CLASS_BUNKER

    # ── Step 4: Clean up water ─────────────────────────────────────
    water_labeled, _ = ndimage.label(mask == CLASS_WATER)
    water_regions = measure.regionprops(water_labeled)

    for region in water_regions:
        area_m2 = region.area * pixel_area_m2
        if area_m2 < MIN_WATER_AREA_M2:
            # Too small — probably shadow, not water
            mask[water_labeled == region.label] = CLASS_BACKGROUND

    # ── Step 5: Morphological cleanup ──────────────────────────────
    # Remove tiny isolated pixels (noise)
    for cls in [CLASS_FAIRWAY, CLASS_GREEN, CLASS_BUNKER, CLASS_TEE_BOX]:
        cls_mask = mask == cls
        cleaned = morphology.remove_small_objects(cls_mask, min_size=5)
        # Restore pixels that were removed
        mask[(cls_mask) & (~cleaned)] = CLASS_BACKGROUND

    return mask


def segment_tile(
    tile_path: Path,
    output_dir: Path = OUTPUT_DIR,
    hole_greens: Optional[list[tuple[float, float]]] = None,
    save_ndvi: bool = False,
) -> Optional[Path]:
    """
    Run NDVI baseline segmentation on a single NAIP tile.

    Args:
        tile_path: Path to 4-band GeoTIFF
        output_dir: Where to save the class mask
        hole_greens: Optional list of (lat, lon) for known green positions
        save_ndvi: Also save the raw NDVI as a GeoTIFF (for visualization)

    Returns path to the output mask GeoTIFF, or None on failure.
    """
    course_id = tile_path.stem

    try:
        ndvi, meta = compute_ndvi(tile_path)
    except Exception as e:
        print(f"  Error computing NDVI for {course_id}: {e}")
        return None

    pixel_size_m = abs(meta["transform"].a)

    # Convert lat/lon green positions to pixel coordinates
    pixel_greens = None
    if hole_greens and meta.get("transform"):
        transform = meta["transform"]
        pixel_greens = []
        for lat, lon in hole_greens:
            col, row = ~transform * (lon, lat)
            if 0 <= row < meta["height"] and 0 <= col < meta["width"]:
                pixel_greens.append((int(row), int(col)))

    # Run segmentation
    mask = ndvi_to_class_mask(ndvi, pixel_size_m, pixel_greens)

    # Save class mask as single-band GeoTIFF
    course_out = output_dir / course_id
    course_out.mkdir(parents=True, exist_ok=True)
    mask_path = course_out / "mask.tif"

    with rasterio.open(tile_path) as src:
        profile = src.profile.copy()

    profile.update(
        count=1,
        dtype="uint8",
        compress="lzw",
        nodata=0,
    )

    with rasterio.open(mask_path, "w", **profile) as dst:
        dst.write(mask, 1)

    # Optionally save NDVI for debugging / visualization
    if save_ndvi:
        ndvi_path = course_out / "ndvi.tif"
        ndvi_profile = profile.copy()
        ndvi_profile.update(dtype="float32", nodata=-9999)
        with rasterio.open(ndvi_path, "w", **ndvi_profile) as dst:
            dst.write(ndvi.astype(np.float32), 1)

    # Log class distribution
    unique, counts = np.unique(mask, return_counts=True)
    total = mask.size
    print(f"  {course_id} segmentation:")
    for cls_id, count in zip(unique, counts):
        name = CLASS_NAMES.get(cls_id, f"class_{cls_id}")
        pct = 100 * count / total
        print(f"    {name}: {pct:.1f}%")

    return mask_path


def segment_batch(
    tiles_dir: Path = NAIP_TILES_DIR,
    output_dir: Path = OUTPUT_DIR,
    limit: Optional[int] = None,
) -> dict:
    """
    Run NDVI segmentation on all tiles in a directory.
    Returns stats dict.
    """
    tiles = sorted(tiles_dir.glob("*.tif"))
    if limit:
        tiles = tiles[:limit]

    print(f"Segmenting {len(tiles)} tiles with NDVI baseline...")
    stats = {"success": 0, "failed": 0}

    for tile_path in tqdm(tiles, desc="NDVI Segmentation"):
        result = segment_tile(tile_path, output_dir, save_ndvi=True)
        if result:
            stats["success"] += 1
        else:
            stats["failed"] += 1

    print(f"\nDone: {stats['success']} segmented, {stats['failed']} failed")
    return stats


# ── CLI ────────────────────────────────────────────────────────────────

@click.command()
@click.option("--tile", type=click.Path(exists=True),
              help="Single tile to segment")
@click.option("--tiles-dir", type=click.Path(exists=True),
              default=str(NAIP_TILES_DIR),
              help="Directory of tiles to batch segment")
@click.option("--output", type=click.Path(),
              default=str(OUTPUT_DIR), help="Output directory")
@click.option("--limit", type=int, default=None,
              help="Max tiles to process")
@click.option("--save-ndvi", is_flag=True,
              help="Also save raw NDVI GeoTIFF")
def main(tile, tiles_dir, output, limit, save_ndvi):
    """NDVI baseline segmentation — the dumbest model that could work."""
    output_dir = Path(output)

    if tile:
        result = segment_tile(Path(tile), output_dir, save_ndvi=save_ndvi)
        if result:
            print(f"\n✓ Mask saved to {result}")
    else:
        segment_batch(Path(tiles_dir), output_dir, limit=limit)


if __name__ == "__main__":
    main()
