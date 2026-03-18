/**
 * Course Map Component — renders an interactive satellite map of the golf hole.
 *
 * Features:
 * - Satellite imagery via MapTiler/OpenFreeMap
 * - Course polygon overlays (fairway, green, bunkers, water)
 * - Player position as animated blue dot
 * - Green markers (front/center/back)
 * - Hazard markers
 * - Zoom controls
 * - Auto-centers on current hole
 *
 * Uses MapLibre GL JS for web. For native, swap to @maplibre/maplibre-react-native.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';

// Types for the map data
export interface MapHoleData {
  holeNumber: number;
  par: number;
  green: {
    center: [number, number]; // [lng, lat]
    front: [number, number];
    back: [number, number];
  };
  tee: [number, number]; // [lng, lat]
  hazards: Array<{
    type: 'bunker' | 'water';
    position: [number, number];
    label: string;
  }>;
}

export interface CoursePolygons {
  fairways?: GeoJSON.FeatureCollection;
  greens?: GeoJSON.FeatureCollection;
  bunkers?: GeoJSON.FeatureCollection;
  water?: GeoJSON.FeatureCollection;
  tee_boxes?: GeoJSON.FeatureCollection;
  course_boundary?: GeoJSON.FeatureCollection;
}

interface CourseMapProps {
  holeData: MapHoleData;
  playerPosition: [number, number] | null; // [lng, lat]
  polygons: CoursePolygons | null;
  onMapReady?: () => void;
}

/**
 * Calculate bearing from point A to point B in degrees (0 = north, clockwise).
 * Used to orient the map so the tee is at the bottom and green is at the top.
 */
function calcBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  // This gives the bearing from A to B. We want the map rotated so "up" = towards green,
  // meaning the bearing should make the green appear at the top of the viewport.
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export default function CourseMap({ holeData, playerPosition, polygons, onMapReady }: CourseMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const playerMarkerRef = useRef<any>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [zoom, setZoom] = useState(17);

  // Initialize map
  useEffect(() => {
    if (Platform.OS !== 'web' || !mapContainerRef.current) return;

    let map: any;

    (async () => {
      const maplibregl = await import('maplibre-gl');

      // Inject MapLibre CSS via link tag (Metro doesn't support CSS imports)
      if (!document.querySelector('#maplibre-css')) {
        const link = document.createElement('link');
        link.id = 'maplibre-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css';
        document.head.appendChild(link);
      }

      // Calculate bearing from tee to green so the hole displays vertically:
      // tee at bottom, green at top (player's perspective looking down the fairway)
      const teeLngLat = holeData.tee;
      const greenLngLat = holeData.green.center;
      const holeBearing = calcBearing(teeLngLat[1], teeLngLat[0], greenLngLat[1], greenLngLat[0]);

      // Center between tee and green
      const center: [number, number] = [
        (teeLngLat[0] + greenLngLat[0]) / 2,
        (teeLngLat[1] + greenLngLat[1]) / 2,
      ];

      map = new maplibregl.Map({
        container: mapContainerRef.current!,
        style: {
          version: 8,
          sources: {
            'satellite': {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 19,
              attribution: 'Esri, Maxar, Earthstar Geographics',
            },
          },
          layers: [
            {
              id: 'satellite-layer',
              type: 'raster',
              source: 'satellite',
              paint: { 'raster-opacity': 1 },
            },
          ],
          glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        },
        center: center,
        zoom: 17,
        pitch: 30,
        bearing: holeBearing,
        attributionControl: false,
      });

      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

      map.on('load', () => {
        mapRef.current = map;
        setMapLoaded(true);
        onMapReady?.();

        // Add course polygons if available
        if (polygons) {
          addPolygonLayers(map, polygons);
        }

        // Add green marker
        addGreenMarkers(map, maplibregl, holeData);

        // Add player position
        if (playerPosition) {
          addPlayerMarker(map, maplibregl, playerPosition);
        }

        // Add hole info overlay
        addHoleOverlay(map, maplibregl, holeData);

        // Fit tightly to the hole after initial load
        const buffer = 0.00015;
        const fitBounds: [[number, number], [number, number]] = [
          [Math.min(teeLngLat[0], greenLngLat[0]) - buffer, Math.min(teeLngLat[1], greenLngLat[1]) - buffer],
          [Math.max(teeLngLat[0], greenLngLat[0]) + buffer, Math.max(teeLngLat[1], greenLngLat[1]) + buffer],
        ];
        map.fitBounds(fitBounds, {
          bearing: holeBearing, pitch: 30,
          padding: { top: 50, bottom: 80, left: 20, right: 20 },
          duration: 0,
        });
      });
    })();

    return () => {
      if (map) map.remove();
    };
  }, []);

  // Update player position
  useEffect(() => {
    if (!mapLoaded || !mapRef.current || !playerPosition) return;

    (async () => {
      const maplibregl = await import('maplibre-gl');
      const map = mapRef.current;

      if (playerMarkerRef.current) {
        playerMarkerRef.current.setLngLat(playerPosition);
      } else {
        addPlayerMarker(map, maplibregl, playerPosition);
      }
    })();
  }, [playerPosition, mapLoaded]);

  // Re-center and re-orient on hole change
  useEffect(() => {
    if (!mapRef.current || !mapLoaded) return;
    const map = mapRef.current;

    const teeLngLat = holeData.tee;
    const greenLngLat = holeData.green.center;
    const holeBearing = calcBearing(teeLngLat[1], teeLngLat[0], greenLngLat[1], greenLngLat[0]);

    // Clear existing markers and re-add for new hole
    try {
      const existingMarkers = document.querySelectorAll('.maplibregl-marker');
      existingMarkers.forEach((m) => m.remove());
    } catch { /* ignore cleanup errors */ }

    (async () => {
      try {
        const maplibregl = await import('maplibre-gl');
        addGreenMarkers(map, maplibregl, holeData);
        addHoleOverlay(map, maplibregl, holeData);
        if (playerPosition) {
          playerMarkerRef.current = addPlayerMarker(map, maplibregl, playerPosition);
        }
      } catch { /* ignore marker errors during rapid hole changes */ }
    })();

    const buffer = 0.00015;
    const bounds: [[number, number], [number, number]] = [
      [Math.min(teeLngLat[0], greenLngLat[0]) - buffer, Math.min(teeLngLat[1], greenLngLat[1]) - buffer],
      [Math.max(teeLngLat[0], greenLngLat[0]) + buffer, Math.max(teeLngLat[1], greenLngLat[1]) + buffer],
    ];

    map.fitBounds(bounds, {
      bearing: holeBearing,
      pitch: 30,
      padding: { top: 50, bottom: 80, left: 20, right: 20 },
      duration: 1000,
    });
  }, [holeData.holeNumber, mapLoaded]);

  // Update polygon layers when data changes
  useEffect(() => {
    if (!mapRef.current || !mapLoaded || !polygons) return;
    addPolygonLayers(mapRef.current, polygons);
  }, [polygons, mapLoaded]);

  const handleZoomIn = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomIn({ duration: 300 });
    }
  }, []);

  const handleZoomOut = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.zoomOut({ duration: 300 });
    }
  }, []);

  const handleCenterOnPlayer = useCallback(() => {
    if (mapRef.current && playerPosition) {
      // Keep the current bearing when centering on player
      const currentBearing = mapRef.current.getBearing();
      mapRef.current.flyTo({ center: playerPosition, zoom: 18, bearing: currentBearing, pitch: 30, duration: 500 });
    }
  }, [playerPosition]);

  const handleCenterOnHole = useCallback(() => {
    if (mapRef.current) {
      const teeLngLat = holeData.tee;
      const greenLngLat = holeData.green.center;
      const holeBearing = calcBearing(teeLngLat[1], teeLngLat[0], greenLngLat[1], greenLngLat[0]);
      const buffer = 0.00015;
      const bounds: [[number, number], [number, number]] = [
        [Math.min(teeLngLat[0], greenLngLat[0]) - buffer, Math.min(teeLngLat[1], greenLngLat[1]) - buffer],
        [Math.max(teeLngLat[0], greenLngLat[0]) + buffer, Math.max(teeLngLat[1], greenLngLat[1]) + buffer],
      ];
      mapRef.current.fitBounds(bounds, {
        bearing: holeBearing, pitch: 30,
        padding: { top: 50, bottom: 80, left: 20, right: 20 },
        duration: 500,
      });
    }
  }, [holeData]);

  if (Platform.OS !== 'web') {
    return (
      <View style={styles.placeholder}>
        <Text style={styles.placeholderText}>Map available on device</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <div
        ref={mapContainerRef}
        style={{ width: '100%', height: '100%', borderRadius: 12, overflow: 'hidden' }}
      />

      {/* Zoom Controls */}
      <View style={styles.zoomControls}>
        <Pressable style={styles.zoomBtn} onPress={handleZoomIn}>
          <Text style={styles.zoomBtnText}>+</Text>
        </Pressable>
        <Pressable style={styles.zoomBtn} onPress={handleZoomOut}>
          <Text style={styles.zoomBtnText}>-</Text>
        </Pressable>
      </View>

      {/* Quick Center Buttons */}
      <View style={styles.centerControls}>
        {playerPosition && (
          <Pressable style={styles.centerBtn} onPress={handleCenterOnPlayer}>
            <Text style={styles.centerBtnText}>Me</Text>
          </Pressable>
        )}
        <Pressable style={styles.centerBtn} onPress={handleCenterOnHole}>
          <Text style={styles.centerBtnText}>Hole</Text>
        </Pressable>
      </View>

      {/* Hole Badge */}
      <View style={styles.holeBadge}>
        <Text style={styles.holeBadgeText}>Hole {holeData.holeNumber}</Text>
        <Text style={styles.holeBadgeSub}>Par {holeData.par}</Text>
      </View>
    </View>
  );
}

// --- Map Layer Helpers ---

function addPolygonLayers(map: any, polygons: CoursePolygons) {
  const layers: Array<{
    id: string;
    data: GeoJSON.FeatureCollection | undefined;
    color: string;
    outlineColor: string;
    opacity: number;
  }> = [
    { id: 'course-boundary', data: polygons.course_boundary as any, color: '#1a472a', outlineColor: '#0d2615', opacity: 0.08 },
    { id: 'fairways', data: polygons.fairways as any, color: '#2d8a4e', outlineColor: '#1a6637', opacity: 0.35 },
    { id: 'greens', data: polygons.greens as any, color: '#00c853', outlineColor: '#009624', opacity: 0.5 },
    { id: 'bunkers', data: polygons.bunkers as any, color: '#f0d58c', outlineColor: '#c9a94e', opacity: 0.6 },
    { id: 'water', data: polygons.water as any, color: '#1976d2', outlineColor: '#0d47a1', opacity: 0.45 },
    { id: 'tee-boxes', data: polygons.tee_boxes as any, color: '#4caf50', outlineColor: '#2e7d32', opacity: 0.4 },
  ];

  for (const layer of layers) {
    if (!layer.data || !layer.data.features || layer.data.features.length === 0) continue;

    const sourceId = `source-${layer.id}`;
    const fillId = `fill-${layer.id}`;
    const lineId = `line-${layer.id}`;

    // Remove existing layers/sources if they exist
    if (map.getLayer(fillId)) map.removeLayer(fillId);
    if (map.getLayer(lineId)) map.removeLayer(lineId);
    if (map.getSource(sourceId)) map.removeSource(sourceId);

    map.addSource(sourceId, { type: 'geojson', data: layer.data });

    map.addLayer({
      id: fillId,
      type: 'fill',
      source: sourceId,
      paint: {
        'fill-color': layer.color,
        'fill-opacity': layer.opacity,
      },
    });

    map.addLayer({
      id: lineId,
      type: 'line',
      source: sourceId,
      paint: {
        'line-color': layer.outlineColor,
        'line-width': 1.5,
        'line-opacity': 0.7,
      },
    });
  }
}

function addGreenMarkers(map: any, maplibregl: any, holeData: MapHoleData) {
  // Green center pin (flag)
  const flagEl = document.createElement('div');
  flagEl.innerHTML = `<div style="
    width: 20px; height: 20px; background: #ff5722; border-radius: 50%;
    border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.4);
    display: flex; align-items: center; justify-content: center;
    font-size: 10px; color: #fff; font-weight: bold;
  ">F</div>`;

  new maplibregl.Marker({ element: flagEl })
    .setLngLat(holeData.green.center)
    .addTo(map);

  // Front of green marker
  const frontEl = document.createElement('div');
  frontEl.innerHTML = `<div style="
    width: 8px; height: 8px; background: #fff; border-radius: 50%;
    border: 1.5px solid #00c853; box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  "></div>`;

  new maplibregl.Marker({ element: frontEl })
    .setLngLat(holeData.green.front)
    .addTo(map);

  // Back of green marker
  const backEl = document.createElement('div');
  backEl.innerHTML = `<div style="
    width: 8px; height: 8px; background: #fff; border-radius: 50%;
    border: 1.5px solid #d32f2f; box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  "></div>`;

  new maplibregl.Marker({ element: backEl })
    .setLngLat(holeData.green.back)
    .addTo(map);

  // Tee marker
  const teeEl = document.createElement('div');
  teeEl.innerHTML = `<div style="
    width: 14px; height: 14px; background: #fff; border-radius: 3px;
    border: 2px solid #1a472a; box-shadow: 0 1px 4px rgba(0,0,0,0.3);
    display: flex; align-items: center; justify-content: center;
    font-size: 8px; color: #1a472a; font-weight: bold;
  ">T</div>`;

  new maplibregl.Marker({ element: teeEl })
    .setLngLat(holeData.tee)
    .addTo(map);
}

function addPlayerMarker(map: any, maplibregl: any, position: [number, number]) {
  const el = document.createElement('div');
  el.innerHTML = `<div style="
    width: 18px; height: 18px; background: #2196F3; border-radius: 50%;
    border: 3px solid #fff; box-shadow: 0 0 0 2px rgba(33,150,243,0.4), 0 2px 8px rgba(0,0,0,0.3);
    animation: pulse 2s infinite;
  "></div>
  <style>
    @keyframes pulse {
      0% { box-shadow: 0 0 0 2px rgba(33,150,243,0.4), 0 2px 8px rgba(0,0,0,0.3); }
      50% { box-shadow: 0 0 0 8px rgba(33,150,243,0.15), 0 2px 8px rgba(0,0,0,0.3); }
      100% { box-shadow: 0 0 0 2px rgba(33,150,243,0.4), 0 2px 8px rgba(0,0,0,0.3); }
    }
  </style>`;

  const marker = new maplibregl.Marker({ element: el })
    .setLngLat(position)
    .addTo(map);

  return marker;
}

function addHoleOverlay(map: any, maplibregl: any, holeData: MapHoleData) {
  // Add hazard markers
  for (const hazard of holeData.hazards) {
    const color = hazard.type === 'water' ? '#1976d2' : '#c9a94e';
    const el = document.createElement('div');
    el.innerHTML = `<div style="
      padding: 2px 5px; background: ${color}; border-radius: 3px;
      font-size: 9px; color: #fff; font-weight: bold; white-space: nowrap;
      box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    ">${hazard.label}</div>`;

    new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat(hazard.position)
      .addTo(map);
  }
}

// --- Demo Hole Data for Pebble Beach ---

export const PEBBLE_BEACH_HOLES: MapHoleData[] = [
  {
    holeNumber: 1, par: 4,
    tee: [-121.9498, 36.5688],
    green: { center: [-121.9472, 36.5694], front: [-121.9474, 36.5693], back: [-121.9470, 36.5695] },
    hazards: [{ type: 'bunker', position: [-121.9475, 36.5696], label: 'Bunker R' }],
  },
  {
    holeNumber: 2, par: 5,
    tee: [-121.9468, 36.5698],
    green: { center: [-121.9438, 36.5712], front: [-121.9440, 36.5711], back: [-121.9436, 36.5713] },
    hazards: [{ type: 'bunker', position: [-121.9441, 36.5714], label: 'Bunker L' }],
  },
  {
    holeNumber: 3, par: 3,
    tee: [-121.9434, 36.5716],
    green: { center: [-121.9422, 36.5720], front: [-121.9424, 36.5719], back: [-121.9420, 36.5721] },
    hazards: [{ type: 'water', position: [-121.9420, 36.5723], label: 'Ocean' }],
  },
  {
    holeNumber: 4, par: 4,
    tee: [-121.9419, 36.5724],
    green: { center: [-121.9403, 36.5729], front: [-121.9405, 36.5728], back: [-121.9401, 36.5730] },
    hazards: [{ type: 'bunker', position: [-121.9404, 36.5731], label: 'Greenside' }],
  },
  {
    holeNumber: 5, par: 4,
    tee: [-121.9399, 36.5733],
    green: { center: [-121.9388, 36.5741], front: [-121.9390, 36.5740], back: [-121.9386, 36.5742] },
    hazards: [{ type: 'water', position: [-121.9385, 36.5744], label: 'Ocean' }],
  },
  {
    holeNumber: 6, par: 3,
    tee: [-121.9385, 36.5745],
    green: { center: [-121.9377, 36.5752], front: [-121.9379, 36.5751], back: [-121.9375, 36.5753] },
    hazards: [{ type: 'water', position: [-121.9373, 36.5755], label: 'Cliffs' }],
  },
  {
    holeNumber: 7, par: 3,
    tee: [-121.9373, 36.5756],
    green: { center: [-121.9367, 36.5761], front: [-121.9369, 36.5760], back: [-121.9365, 36.5762] },
    hazards: [
      { type: 'water', position: [-121.9363, 36.5764], label: 'Ocean' },
      { type: 'bunker', position: [-121.9370, 36.5763], label: 'Bunker L' },
    ],
  },
  {
    holeNumber: 8, par: 4,
    tee: [-121.9364, 36.5766],
    green: { center: [-121.9356, 36.5779], front: [-121.9358, 36.5778], back: [-121.9354, 36.5780] },
    hazards: [{ type: 'water', position: [-121.9352, 36.5782], label: 'Cliffs' }],
  },
  {
    holeNumber: 9, par: 5,
    tee: [-121.9353, 36.5783],
    green: { center: [-121.9380, 36.5772], front: [-121.9378, 36.5773], back: [-121.9382, 36.5771] },
    hazards: [{ type: 'bunker', position: [-121.9383, 36.5770], label: 'Fairway Bunker' }],
  },
  {
    holeNumber: 10, par: 4,
    tee: [-121.9384, 36.5769],
    green: { center: [-121.9406, 36.5758], front: [-121.9404, 36.5759], back: [-121.9408, 36.5757] },
    hazards: [{ type: 'bunker', position: [-121.9409, 36.5756], label: 'Bunker R' }],
  },
  {
    holeNumber: 11, par: 4,
    tee: [-121.9410, 36.5754],
    green: { center: [-121.9428, 36.5743], front: [-121.9426, 36.5744], back: [-121.9430, 36.5742] },
    hazards: [{ type: 'bunker', position: [-121.9431, 36.5741], label: 'Greenside' }],
  },
  {
    holeNumber: 12, par: 3,
    tee: [-121.9432, 36.5739],
    green: { center: [-121.9443, 36.5733], front: [-121.9441, 36.5734], back: [-121.9445, 36.5732] },
    hazards: [{ type: 'bunker', position: [-121.9446, 36.5731], label: 'Deep Bunker' }],
  },
  {
    holeNumber: 13, par: 4,
    tee: [-121.9447, 36.5729],
    green: { center: [-121.9462, 36.5720], front: [-121.9460, 36.5721], back: [-121.9464, 36.5719] },
    hazards: [{ type: 'water', position: [-121.9465, 36.5718], label: 'Creek' }],
  },
  {
    holeNumber: 14, par: 5,
    tee: [-121.9466, 36.5716],
    green: { center: [-121.9488, 36.5704], front: [-121.9486, 36.5705], back: [-121.9490, 36.5703] },
    hazards: [{ type: 'bunker', position: [-121.9491, 36.5702], label: 'Bunker L' }],
  },
  {
    holeNumber: 15, par: 4,
    tee: [-121.9492, 36.5700],
    green: { center: [-121.9505, 36.5692], front: [-121.9503, 36.5693], back: [-121.9507, 36.5691] },
    hazards: [{ type: 'bunker', position: [-121.9508, 36.5690], label: 'Greenside R' }],
  },
  {
    holeNumber: 16, par: 3,
    tee: [-121.9509, 36.5688],
    green: { center: [-121.9517, 36.5682], front: [-121.9515, 36.5683], back: [-121.9519, 36.5681] },
    hazards: [{ type: 'bunker', position: [-121.9520, 36.5680], label: 'Bunker' }],
  },
  {
    holeNumber: 17, par: 4,
    tee: [-121.9521, 36.5678],
    green: { center: [-121.9510, 36.5670], front: [-121.9512, 36.5671], back: [-121.9508, 36.5669] },
    hazards: [{ type: 'water', position: [-121.9506, 36.5667], label: 'Ocean' }],
  },
  {
    holeNumber: 18, par: 5,
    tee: [-121.9507, 36.5665],
    green: { center: [-121.9496, 36.5684], front: [-121.9498, 36.5683], back: [-121.9494, 36.5685] },
    hazards: [
      { type: 'water', position: [-121.9493, 36.5687], label: 'Ocean L' },
      { type: 'bunker', position: [-121.9499, 36.5686], label: 'Bunker R' },
    ],
  },
];

const styles = StyleSheet.create({
  container: { width: '100%', height: '100%' as any, flex: 1, minHeight: 400, borderRadius: 0, overflow: 'hidden', position: 'relative' },
  placeholder: { width: '100%', flex: 1, minHeight: 400, backgroundColor: '#2d5a3d', justifyContent: 'center', alignItems: 'center' },
  placeholderText: { color: '#aad4aa', fontSize: 14 },
  zoomControls: { position: 'absolute', right: 10, top: 10, gap: 4 },
  zoomBtn: {
    width: 36, height: 36, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.9)',
    justifyContent: 'center', alignItems: 'center', marginBottom: 4,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, elevation: 3,
  },
  zoomBtnText: { fontSize: 20, fontWeight: 'bold', color: '#333' },
  centerControls: { position: 'absolute', right: 10, bottom: 10, gap: 4 },
  centerBtn: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.9)', marginBottom: 4,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, elevation: 3,
  },
  centerBtnText: { fontSize: 12, fontWeight: '600', color: '#1a472a' },
  holeBadge: {
    position: 'absolute', left: 10, top: 10,
    backgroundColor: 'rgba(26,71,42,0.85)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6,
  },
  holeBadgeText: { color: '#fff', fontSize: 13, fontWeight: 'bold' },
  holeBadgeSub: { color: '#aad4aa', fontSize: 11 },
});
