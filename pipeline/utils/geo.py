"""
Geospatial utilities for the pipeline.
Bounding box calculations, coordinate transforms, polygon operations.
"""

from __future__ import annotations

import math
from typing import Tuple, Union

import numpy as np
from shapely.geometry import Polygon, MultiPolygon, shape, mapping
from shapely.ops import unary_union
import rasterio
from rasterio.transform import from_bounds


def course_bbox(
    center_lat: float,
    center_lon: float,
    size_m: float = 1500,
) -> Tuple[float, float, float, float]:
    """
    Compute a bounding box (west, south, east, north) centered on a point.
    Size is in meters, approximated using latitude-adjusted degrees.
    """
    lat_offset = (size_m / 2) / 111_320
    lon_offset = (size_m / 2) / (111_320 * math.cos(math.radians(center_lat)))
    return (
        center_lon - lon_offset,  # west
        center_lat - lat_offset,  # south
        center_lon + lon_offset,  # east
        center_lat + lat_offset,  # north
    )


def bbox_to_pixel_transform(
    bbox: Tuple[float, float, float, float],
    width_px: int,
    height_px: int,
) -> rasterio.transform.Affine:
    """Create a rasterio affine transform from a bounding box and pixel dims."""
    west, south, east, north = bbox
    return from_bounds(west, south, east, north, width_px, height_px)


def polygon_area_m2(geom: Polygon, center_lat: float) -> float:
    """
    Approximate polygon area in square meters.
    Converts from degree-based polygon using latitude-adjusted scaling.
    """
    m_per_deg_lat = 111_320
    m_per_deg_lon = 111_320 * math.cos(math.radians(center_lat))

    coords = np.array(geom.exterior.coords)
    scaled = coords.copy()
    scaled[:, 0] *= m_per_deg_lon
    scaled[:, 1] *= m_per_deg_lat
    scaled_poly = Polygon(scaled)
    return scaled_poly.area


def polygon_compactness(geom: Polygon) -> float:
    """
    Compactness ratio: 4π·area / perimeter².
    Perfect circle = 1.0. Elongated shapes → 0.
    Greens tend to be compact (0.4–0.8). Fairways are elongated (<0.2).
    """
    if geom.length == 0:
        return 0.0
    return (4 * math.pi * geom.area) / (geom.length ** 2)


def simplify_polygon(
    geom: Polygon | MultiPolygon,
    tolerance_m: float,
    center_lat: float,
) -> Polygon | MultiPolygon:
    """
    Simplify a polygon using Douglas-Peucker, with tolerance in meters.
    Converts tolerance from meters to approximate degrees.
    """
    tol_deg = tolerance_m / (111_320 * math.cos(math.radians(center_lat)))
    simplified = geom.simplify(tol_deg, preserve_topology=True)
    return simplified


def smooth_polygon(geom: Polygon, iterations: int = 2) -> Polygon:
    """
    Chaikin corner-cutting smoothing to remove jagged pixel artifacts.
    """
    coords = list(geom.exterior.coords)[:-1]  # Remove closing duplicate

    for _ in range(iterations):
        if len(coords) < 3:
            break
        new_coords = []
        for i in range(len(coords)):
            p0 = coords[i]
            p1 = coords[(i + 1) % len(coords)]
            q = (0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1])
            r = (0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1])
            new_coords.extend([q, r])
        coords = new_coords

    if len(coords) >= 3:
        return Polygon(coords)
    return geom


def raster_to_polygons(
    mask: np.ndarray,
    transform: rasterio.transform.Affine,
    class_value: int,
    min_area_px: int = 10,
) -> list[Polygon]:
    """
    Convert a raster class mask to vector polygons for a specific class.
    Filters by minimum pixel area to remove noise.
    """
    from rasterio.features import shapes

    binary = (mask == class_value).astype(np.uint8)
    polygons = []

    for geom_dict, value in shapes(binary, transform=transform):
        if value == 1:
            poly = shape(geom_dict)
            if poly.is_valid and poly.area > 0:
                # Rough pixel area filter
                n_pixels = np.sum(binary)
                if n_pixels >= min_area_px:
                    polygons.append(poly)

    return polygons


def distance_m(
    lat1: float, lon1: float, lat2: float, lon2: float
) -> float:
    """Haversine distance in meters between two lat/lon points."""
    R = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
