/**
 * Course data package types.
 * PRD Section 7.1 — each course is a single downloadable package.
 */

export interface CoursePackage {
  metadata: CourseMetadata;
  holes: CourseHole[];
  polygons: CoursePolygons | null;
  weather_cache: WeatherCache | null;
}

export interface CourseMetadata {
  id: string;
  name: string;
  address: string;
  center_lat: number;
  center_lon: number;
  par: number;
  slope_rating: number;
  course_rating: number;
  tier: CourseTier;
  last_updated: string;
}

export type CourseTier = 'gold' | 'silver' | 'bronze';

export interface CourseHole {
  hole_number: number;
  par: number;
  handicap_index: number;
  tee_positions: TeePosition[];
  green: GreenCoordinates;
  green_elevation: ElevationData;
  green_slope: GreenInfo;
  hazards: Hazard[];
  layup_targets: LayupTarget[];
  elevation_waypoints: ElevationWaypoint[];
}

export interface TeePosition {
  name: string;
  lat: number;
  lon: number;
  distance_yards: number;
}

export interface GreenCoordinates {
  center_lat: number;
  center_lon: number;
  front_lat: number;
  front_lon: number;
  back_lat: number;
  back_lon: number;
}

export interface ElevationData {
  center_ft: number;
  front_ft: number;
  back_ft: number;
}

export interface GreenInfo {
  direction: string;
  severity: 'mild' | 'moderate' | 'severe';
  notes: string;
  best_miss?: string;
  worst_miss?: string;
}

export interface Hazard {
  type: 'bunker' | 'water' | 'lateral_water' | 'ob' | 'trees';
  lat: number;
  lon: number;
  description: string;
  side_of_green?: string;
}

export interface LayupTarget {
  lat: number;
  lon: number;
  label: string;
  distance_from_green: number;
}

export interface ElevationWaypoint {
  lat: number;
  lon: number;
  elevation_ft: number;
}

/**
 * GeoJSON polygons for lie detection.
 * Sourced from OpenStreetMap via Overpass API.
 */
export interface CoursePolygons {
  course_boundary: GeoJSONFeatureCollection | null;
  fairways: GeoJSONFeatureCollection | null;
  greens: GeoJSONFeatureCollection | null;
  bunkers: GeoJSONFeatureCollection | null;
  water: GeoJSONFeatureCollection | null;
  tee_boxes: GeoJSONFeatureCollection | null;
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

export interface GeoJSONFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export interface WeatherCache {
  hourly_forecast: HourlyForecast[];
  fetched_at: string;
}

export interface HourlyForecast {
  time: string;
  temperature_f: number;
  wind_speed_mph: number;
  wind_direction_degrees: number;
  precipitation_chance: number;
}
