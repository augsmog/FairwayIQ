"""
Step 01: Fetch NAIP tiles for golf courses.

Downloads 4-band (RGB + Near-Infrared) NAIP imagery from Microsoft
Planetary Computer STAC API. No API key required.

Usage:
    python 01_fetch_naip.py --courses courses.csv --output data/naip_tiles/
    python 01_fetch_naip.py --lat 36.5683 --lon -121.9506 --course-id pebble-beach

Karpathy Step 1: "Become one with the data."
Run this first. Look at the tiles. Understand what you're working with.
"""
from __future__ import annotations

import csv
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Optional

import click
import numpy as np
import requests
from tqdm import tqdm

try:
    import rasterio
    from rasterio.io import MemoryFile
    from rasterio.windows import from_bounds
    from rasterio.warp import calculate_default_transform, reproject, Resampling
except ImportError:
    print("rasterio not installed. Run: pip install rasterio")
    sys.exit(1)

from config import (
    NAIP_STAC_URL,
    NAIP_COLLECTION,
    NAIP_TILE_SIZE_M,
    NAIP_PREFERRED_YEARS,
    NAIP_TILES_DIR,
    NAIP_CONCURRENT_DOWNLOADS,
)
from utils.geo import course_bbox


def search_naip_items(
    center_lat: float,
    center_lon: float,
    preferred_years: list[int] | None = None,
) -> list[dict]:
    """
    Search the Planetary Computer STAC API for NAIP items covering a point.
    Returns items sorted by year (most recent first).
    """
    if preferred_years is None:
        preferred_years = NAIP_PREFERRED_YEARS

    bbox = course_bbox(center_lat, center_lon, size_m=100)

    search_url = f"{NAIP_STAC_URL}/search"
    payload = {
        "collections": [NAIP_COLLECTION],
        "bbox": list(bbox),
        "limit": 20,
        "sortby": [{"field": "datetime", "direction": "desc"}],
    }

    resp = requests.post(search_url, json=payload, timeout=30)
    resp.raise_for_status()
    data = resp.json()

    items = data.get("features", [])

    # Prefer items from our preferred years
    def year_priority(item):
        dt = item.get("properties", {}).get("datetime", "")
        year = int(dt[:4]) if dt else 0
        try:
            return preferred_years.index(year)
        except ValueError:
            return len(preferred_years)

    items.sort(key=year_priority)
    return items


def get_naip_download_url(item: dict) -> Optional[str]:
    """
    Extract the best download URL from a STAC item.
    Prefers the 'image' asset (4-band RGBIR).
    """
    assets = item.get("assets", {})

    # Planetary Computer uses 'image' for the main asset
    for key in ["image", "visual", "data"]:
        if key in assets:
            href = assets[key].get("href", "")
            if href:
                return href

    return None


def sign_planetary_computer_url(url: str) -> str:
    """
    Sign a Planetary Computer URL for anonymous access.
    PC requires signing even for public data.
    """
    sign_url = "https://planetarycomputer.microsoft.com/api/sas/v1/sign"
    resp = requests.get(sign_url, params={"href": url}, timeout=10)
    if resp.status_code == 200:
        return resp.json().get("href", url)
    # Fall back to unsigned URL
    return url


def download_and_crop_tile(
    download_url: str,
    center_lat: float,
    center_lon: float,
    output_path: Path,
    tile_size_m: int = NAIP_TILE_SIZE_M,
) -> bool:
    """
    Download a NAIP tile and crop to the course bounding box.
    Saves as a 4-band GeoTIFF.

    Returns True on success, False on failure.
    """
    bbox = course_bbox(center_lat, center_lon, size_m=tile_size_m)
    west, south, east, north = bbox

    try:
        signed_url = sign_planetary_computer_url(download_url)

        with rasterio.open(signed_url) as src:
            # Reproject WGS84 bbox into the raster's CRS
            from pyproj import Transformer
            transformer = Transformer.from_crs("EPSG:4326", src.crs, always_xy=True)
            proj_west, proj_south = transformer.transform(west, south)
            proj_east, proj_north = transformer.transform(east, north)

            # Transform projected bbox to pixel coordinates
            window = from_bounds(proj_west, proj_south, proj_east, proj_north, src.transform)

            # Clamp window to source bounds
            window = window.intersection(
                rasterio.windows.Window(0, 0, src.width, src.height)
            )

            if window.width < 10 or window.height < 10:
                return False

            # Read all bands within the window
            data = src.read(window=window)
            transform = src.window_transform(window)

            # Write cropped tile
            output_path.parent.mkdir(parents=True, exist_ok=True)
            profile = src.profile.copy()
            profile.update(
                width=int(window.width),
                height=int(window.height),
                transform=transform,
                driver="GTiff",
                compress="lzw",
            )

            with rasterio.open(output_path, "w", **profile) as dst:
                dst.write(data)

        return True

    except Exception as e:
        print(f"  Error downloading tile: {e}")
        return False


def fetch_course_tile(
    course_id: str,
    center_lat: float,
    center_lon: float,
    output_dir: Path = NAIP_TILES_DIR,
    force: bool = False,
) -> Optional[Path]:
    """
    Fetch a NAIP tile for a single course.
    Returns the output path on success, None on failure.
    """
    output_path = output_dir / f"{course_id}.tif"

    if output_path.exists() and not force:
        return output_path

    items = search_naip_items(center_lat, center_lon)

    if not items:
        print(f"  No NAIP imagery found for {course_id} "
              f"({center_lat}, {center_lon})")
        return None

    # Try items in preference order until one works
    for item in items[:3]:
        url = get_naip_download_url(item)
        if not url:
            continue

        year = item.get("properties", {}).get("datetime", "unknown")[:4]
        print(f"  Trying NAIP {year} for {course_id}...")

        if download_and_crop_tile(url, center_lat, center_lon, output_path):
            print(f"  ✓ Saved {output_path.name} "
                  f"({output_path.stat().st_size / 1024:.0f} KB)")
            return output_path

    print(f"  ✗ Failed to fetch tile for {course_id}")
    return None


def fetch_batch(
    courses_csv: Path,
    output_dir: Path = NAIP_TILES_DIR,
    max_workers: int = NAIP_CONCURRENT_DOWNLOADS,
    limit: Optional[int] = None,
    force: bool = False,
) -> dict:
    """
    Fetch NAIP tiles for a batch of courses from a CSV file.
    CSV must have columns: course_id, center_lat, center_lon

    Returns stats dict with success/failure counts.
    """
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

    print(f"Fetching NAIP tiles for {len(courses)} courses "
          f"(max_workers={max_workers})...")
    stats = {"success": 0, "failed": 0, "skipped": 0}

    # Separate cached courses from ones that need downloading
    to_download = []
    for course in courses:
        output_path = output_dir / f"{course['course_id']}.tif"
        if output_path.exists() and not force:
            stats["skipped"] += 1
        else:
            to_download.append(course)

    if not to_download:
        print(f"\nDone: {stats['success']} fetched, "
              f"{stats['skipped']} cached, {stats['failed']} failed")
        return stats

    def _fetch_one(course: dict) -> tuple[str, bool]:
        """Fetch a single course tile. Returns (course_id, success)."""
        try:
            result = fetch_course_tile(
                course["course_id"],
                course["center_lat"],
                course["center_lon"],
                output_dir,
                force=force,
            )
            return (course["course_id"], result is not None)
        except Exception as e:
            print(f"  Error fetching {course['course_id']}: {e}")
            return (course["course_id"], False)

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {
            executor.submit(_fetch_one, course): course
            for course in to_download
        }
        for future in tqdm(
            as_completed(futures), total=len(futures), desc="Fetching NAIP"
        ):
            course_id, success = future.result()
            if success:
                stats["success"] += 1
            else:
                stats["failed"] += 1

    print(f"\nDone: {stats['success']} fetched, "
          f"{stats['skipped']} cached, {stats['failed']} failed")
    return stats


def inspect_tile(tile_path: Path) -> dict:
    """
    Quick inspection of a NAIP tile — for Karpathy Step 1.
    Look at your data before doing anything else.
    """
    with rasterio.open(tile_path) as src:
        info = {
            "path": str(tile_path),
            "size_mb": tile_path.stat().st_size / (1024 * 1024),
            "bands": src.count,
            "width": src.width,
            "height": src.height,
            "crs": str(src.crs),
            "resolution_m": abs(src.transform.a),  # pixel size in CRS units
            "bounds": {
                "west": src.bounds.left,
                "south": src.bounds.bottom,
                "east": src.bounds.right,
                "north": src.bounds.top,
            },
        }

        # Band statistics
        for i in range(1, src.count + 1):
            band = src.read(i).astype(np.float32)
            band_name = {1: "Red", 2: "Green", 3: "Blue", 4: "NIR"}.get(
                i, f"Band{i}"
            )
            info[f"band_{band_name}"] = {
                "min": float(np.nanmin(band)),
                "max": float(np.nanmax(band)),
                "mean": float(np.nanmean(band)),
                "std": float(np.nanstd(band)),
            }

    return info


# ── CLI ────────────────────────────────────────────────────────────────

@click.command()
@click.option("--courses", type=click.Path(exists=True),
              help="CSV file with course_id, center_lat, center_lon")
@click.option("--lat", type=float, help="Single course latitude")
@click.option("--lon", type=float, help="Single course longitude")
@click.option("--course-id", type=str, default="test_course",
              help="Course ID for single fetch")
@click.option("--output", type=click.Path(), default=str(NAIP_TILES_DIR),
              help="Output directory")
@click.option("--limit", type=int, default=None,
              help="Max courses to process")
@click.option("--force", is_flag=True, help="Re-download existing tiles")
@click.option("--inspect", "inspect_path", type=click.Path(exists=True),
              help="Inspect an existing tile (Karpathy Step 1)")
def main(courses, lat, lon, course_id, output, limit, force, inspect_path):
    """Fetch NAIP satellite tiles for golf courses."""
    output_dir = Path(output)
    output_dir.mkdir(parents=True, exist_ok=True)

    if inspect_path:
        import json
        info = inspect_tile(Path(inspect_path))
        print(json.dumps(info, indent=2))
        return

    if courses:
        fetch_batch(Path(courses), output_dir, limit=limit, force=force)
    elif lat is not None and lon is not None:
        result = fetch_course_tile(course_id, lat, lon, output_dir, force)
        if result:
            info = inspect_tile(result)
            import json
            print(json.dumps(info, indent=2))
    else:
        print("Provide --courses CSV or --lat/--lon for a single course.")
        sys.exit(1)


if __name__ == "__main__":
    main()
