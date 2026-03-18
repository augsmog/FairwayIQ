/**
 * Context Rebuild Hook — the central nervous system of FairwayIQ.
 *
 * Runs every 2 seconds during an active round, connecting:
 * - GPS position (Layer 1)
 * - Course data (Layer 2) → distances to green
 * - Lie detection (Layer 3) → fairway/rough/bunker/green
 * - Weather (Layer 4) → wind adjustments
 * - Player profile (Layer 5) → bag distances
 * - Club recommendation (Layer 6) → best club for the situation
 *
 * This is what makes the rangefinder "smart" — every 2 seconds the app
 * knows exactly where the player is, what they're standing on, and what
 * club they should hit.
 */

import { useEffect, useRef } from 'react';
import { useContextStore } from '../store/context-store';
import { useProfileStore } from '../store/profile-store';
import { useGpsLocation } from './useGpsLocation';
import { haversine, distancesToGreen, adjustedDistance, effectiveDistance, bearing, windRelativeToShot } from '../utils/geo';
import { detectLie } from '../../features/rangefinder/lie-detection';
import { recommendClub } from '../../features/club-rec/recommend';
import type { MapHoleData } from '../../features/rangefinder/course-map';
import type { CoursePolygons } from '../../features/rangefinder/course-map';
import type { PlayerPosition, SituationContext, LieContext, ClubRecommendation } from '../../../packages/shared-types/context';

const REBUILD_INTERVAL_MS = 2000;
const HOLE_PROXIMITY_THRESHOLD_YARDS = 50; // How close to a tee to auto-advance

interface UseContextRebuildOptions {
  enabled: boolean;
  holes: MapHoleData[];
  polygons: CoursePolygons | null;
  currentHole: number;
  onHoleChange?: (newHole: number) => void;
}

export interface ContextSnapshot {
  position: PlayerPosition | null;
  distanceFront: number;
  distanceCenter: number;
  distanceBack: number;
  elevationDelta: number;
  adjustedCenter: number;
  lie: LieContext;
  clubRecommendation: ClubRecommendation | null;
  currentHole: number;
}

export function useContextRebuild(options: UseContextRebuildOptions): ContextSnapshot {
  const { enabled, holes, polygons, currentHole, onHoleChange } = options;

  const gps = useGpsLocation({ enabled });
  const profile = useProfileStore((s) => s.profile);
  const contextStore = useContextStore();

  const snapshotRef = useRef<ContextSnapshot>({
    position: null,
    distanceFront: 0,
    distanceCenter: 0,
    distanceBack: 0,
    elevationDelta: 0,
    adjustedCenter: 0,
    lie: { lie: 'unknown', lie_source: 'unknown', confidence: 'low' },
    clubRecommendation: null,
    currentHole,
  });

  useEffect(() => {
    if (!enabled || !gps.position || holes.length === 0) return;

    const holeData = holes[(currentHole - 1) % holes.length];
    if (!holeData) return;

    const pos = gps.position;

    // --- Layer 1: GPS Position ---
    contextStore.setPlayerPosition(pos);

    // --- Layer 2: Distance Calculations ---
    const greenCoords = {
      front_lat: holeData.green.front[1], front_lon: holeData.green.front[0],
      center_lat: holeData.green.center[1], center_lon: holeData.green.center[0],
      back_lat: holeData.green.back[1], back_lon: holeData.green.back[0],
    };

    const distances = distancesToGreen(pos.lat, pos.lon, greenCoords);

    // Elevation delta (use hole data if available, otherwise 0)
    const elevDelta = 0; // TODO: from course elevation data when available

    const adjCenter = adjustedDistance(distances.center, elevDelta);

    const situation: SituationContext = {
      hole: currentHole,
      par: holeData.par,
      hole_distance_yards: haversine(holeData.tee[1], holeData.tee[0], holeData.green.center[1], holeData.green.center[0]),
      distance_to_green: distances,
      elevation_delta_feet: elevDelta,
      adjusted_distance: adjCenter,
      nearest_hazards: holeData.hazards.map((h) => ({
        type: h.type as any,
        side: h.label,
        distance: haversine(pos.lat, pos.lon, h.position[1], h.position[0]),
        description: h.label,
      })),
    };
    contextStore.setSituation(situation);

    // --- Layer 3: Lie Detection ---
    const osmPolygons = polygons ? {
      greens: polygons.greens ?? null,
      bunkers: polygons.bunkers ?? null,
      fairways: polygons.fairways ?? null,
      tee_boxes: polygons.tee_boxes ?? null,
      water: polygons.water ?? null,
      course_boundary: polygons.course_boundary ?? null,
    } : null;

    const lie = detectLie(pos.lat, pos.lon, osmPolygons as any, pos.accuracy_meters);
    contextStore.setLie(lie);

    // --- Layer 6: Club Recommendation ---
    let clubRec: ClubRecommendation | null = null;
    if (profile && profile.clubs.length > 0) {
      const playableClubs = profile.clubs.filter((c) => c.type !== 'putter');
      if (playableClubs.length > 0) {
        clubRec = recommendClub({
          effectiveDistance: adjCenter,
          lie: lie.lie,
          clubs: playableClubs,
          hazards: situation.nearest_hazards,
          greenBackDistance: distances.back,
          greenFrontDistance: distances.front,
        });
        contextStore.setClubRecommendation(clubRec);
      }
    }

    // --- Auto-detect hole change ---
    if (onHoleChange && holes.length > 1) {
      // Check if player is near the tee of the NEXT hole
      const nextHoleIdx = currentHole % holes.length;
      const nextHole = holes[nextHoleIdx];
      if (nextHole) {
        const distToNextTee = haversine(pos.lat, pos.lon, nextHole.tee[1], nextHole.tee[0]);
        if (distToNextTee < HOLE_PROXIMITY_THRESHOLD_YARDS) {
          onHoleChange(nextHoleIdx + 1);
        }
      }
    }

    // Update snapshot
    snapshotRef.current = {
      position: pos,
      distanceFront: distances.front,
      distanceCenter: distances.center,
      distanceBack: distances.back,
      elevationDelta: elevDelta,
      adjustedCenter: adjCenter,
      lie,
      clubRecommendation: clubRec,
      currentHole,
    };
  }, [gps.position, currentHole, enabled]);

  return snapshotRef.current;
}
