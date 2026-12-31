// Customizes OpenFreeMap Liberty vector style into 3 ultra-readable 3D map themes
import { OPENFREEMAP_STYLE_URL, ESRI_SATELLITE_TILES } from './config.js';

let cachedBaseStyle = null;

async function fetchBaseStyle() {
  if (cachedBaseStyle) return structuredClone(cachedBaseStyle);
  const res = await fetch(OPENFREEMAP_STYLE_URL);
  if (!res.ok) throw new Error('Không tải được dữ liệu bản đồ');
  cachedBaseStyle = await res.json();
  return structuredClone(cachedBaseStyle);
}

// Create a crisp arrow chevron image for animated route direction indicators
export function createChevronImageData(fill = '#FFFFFF', size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = fill;
  ctx.lineWidth = size * 0.14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 58, 125, 0.35)';
  ctx.shadowBlur = 4;

  // Pointing right (along line direction in MapLibre symbol line placement)
  ctx.beginPath();
  ctx.moveTo(-size * 0.14, -size * 0.24);
  ctx.lineTo(size * 0.16, 0);
  ctx.lineTo(-size * 0.14, size * 0.24);
  ctx.stroke();
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

// Fallback minimal raster style if OpenFreeMap ever fails to fetch
function buildFallbackStyle(mode) {
  const isSat = mode === 'satellite3d';
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: isSat
          ? [ESRI_SATELLITE_TILES]
          : ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: isSat ? '© Esri' : '© OpenStreetMap'
      }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': mode === 'night3d' ? '#0f172a' : '#eef2f6' } },
      { id: 'osm-layer', type: 'raster', source: 'osm' }
    ]
  };
}

export async function buildMapStyle(mode = 'day3d', { navActive = false } = {}) {
  let style;
  try {
    style = await fetchBaseStyle();
  } catch {
    return buildFallbackStyle(mode);
  }

  // Prefer Vietnamese label names first, falling back gracefully to default name
  const vnNameExpr = ['coalesce', ['get', 'name:vi'], ['get', 'name'], ['get', 'name:en']];

  const isDay = mode === 'day3d';
  const isNight = mode === 'night3d';
  const isSat = mode === 'satellite3d';

  // Ensure crisp atmospheric fog/sky for realistic 3D depth horizon
  style.sky = isNight
    ? {
        'sky-color': '#0b1526',
        'sky-horizon-blend': 0.5,
        'horizon-color': '#182b47',
        'horizon-fog-blend': 0.6,
        'fog-color': '#132238',
        'fog-ground-blend': 0.55
      }
    : isSat
      ? {
          'sky-color': '#6ea8dc',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#c7def2',
          'horizon-fog-blend': 0.4,
          'fog-color': '#b8d3eb',
          'fog-ground-blend': 0.35
        }
      : {
          'sky-color': '#88c1f0',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#dcecf8',
          'horizon-fog-blend': 0.45,
          'fog-color': '#eaf1f6',
          'fog-ground-blend': 0.42
        };

  // Add realistic Esri satellite raster source in satellite mode
  if (isSat) {
    style.sources['esri-satellite'] = {
      type: 'raster',
      tiles: [ESRI_SATELLITE_TILES],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© Esri, Maxar, Earthstar'
    };
  }

  const buildingOpacity = navActive ? 0.68 : isSat ? 0.42 : 0.86;

  // Tune every layer for maximum clarity ("3D chân thực nhưng dễ nhìn hơn Google")
  const newLayers = [];
  for (const layer of style.layers) {
    const id = layer.id;

    // Hide noisy small shop/restaurant icons so the 3D map is ultra clean and easy to read!
    if (id === 'poi_r20') {
      continue;
    }
    if (id === 'poi_r7') {
      if (navActive) continue;
      layer.minzoom = 16.5;
    }
    if (id === 'poi_r1' && navActive) {
      layer.minzoom = 16.0;
    }

    // Apply Vietnamese labels cleanly across road/place/water/POI symbols
    if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
      if (
        id.startsWith('highway-name') ||
        id.startsWith('label_') ||
        id.startsWith('water_name') ||
        id.startsWith('waterway_') ||
        id.startsWith('poi_') ||
        id === 'airport'
      ) {
        layer.layout['text-field'] = vnNameExpr;
      }
    }

    // Crisp sunlight-legible halos on street labels
    if (id.startsWith('highway-name')) {
      layer.paint = layer.paint || {};
      if (isNight || isSat) {
        layer.paint['text-color'] = id === 'highway-name-major' ? '#F8FAFC' : '#E2E8F0';
        layer.paint['text-halo-color'] = isSat ? 'rgba(15, 23, 42, 0.92)' : 'rgba(11, 20, 34, 0.95)';
        layer.paint['text-halo-width'] = 2.4;
      } else {
        layer.paint['text-color'] = id === 'highway-name-major' ? '#0F172A' : '#1E293B';
        layer.paint['text-halo-color'] = 'rgba(255, 255, 255, 0.96)';
        layer.paint['text-halo-width'] = 2.4;
      }
      layer.layout = layer.layout || {};
      if (id === 'highway-name-major') {
        layer.layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 12, 11.5, 16, 14.5, 19, 17];
      } else if (id === 'highway-name-minor') {
        layer.layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 14, 10.5, 17, 13.5, 19, 15.5];
      }
    }

    if (id.startsWith('label_') || id.startsWith('water_name')) {
      layer.paint = layer.paint || {};
      if (isNight || isSat) {
        layer.paint['text-color'] = id.startsWith('water_name') ? '#7DD3FC' : '#F1F5F9';
        layer.paint['text-halo-color'] = 'rgba(10, 18, 30, 0.92)';
        layer.paint['text-halo-width'] = 2;
      } else {
        layer.paint['text-halo-color'] = 'rgba(255, 255, 255, 0.95)';
        layer.paint['text-halo-width'] = 2;
      }
    }

    if (isDay) {
      // Soft architectural sunlit palette inspired by Apple Maps clarity
      if (id === 'background') layer.paint['background-color'] = '#EEF2F5';
      if (id === 'park' || id === 'landcover_grass') layer.paint['fill-color'] = '#CBEBC3';
      if (id === 'landcover_wood') layer.paint['fill-color'] = '#B7E1AD';
      if (id === 'landuse_residential') layer.paint['fill-color'] = '#E9EEF2';
      if (id === 'landuse_hospital') layer.paint['fill-color'] = '#F9E4E4';
      if (id === 'landuse_school') layer.paint['fill-color'] = '#F3EEE0';
      if (id === 'water') layer.paint['fill-color'] = '#94CEF4';
      if (id === 'waterway_river' || id === 'waterway_other') layer.paint['line-color'] = '#94CEF4';

      // Crisp clean high-contrast roads & casings
      if (id.endsWith('_casing') && (id.startsWith('road_') || id.startsWith('bridge_'))) {
        layer.paint['line-color'] = '#C9D3DC';
      }
      if (id === 'road_minor' || id === 'bridge_street') {
        layer.paint['line-color'] = '#FFFFFF';
      }
      if (id === 'road_secondary_tertiary' || id === 'bridge_secondary_tertiary') {
        layer.paint['line-color'] = '#FFF8E6';
      }
      if (id === 'road_trunk_primary' || id === 'bridge_trunk_primary') {
        layer.paint['line-color'] = '#FFE3A3';
      }
      if (id === 'road_motorway' || id === 'bridge_motorway') {
        layer.paint['line-color'] = '#FFC875';
      }
      if (id === 'road_service_track') {
        layer.paint['line-color'] = '#F8FAFC';
      }
      if (id === 'building') {
        layer.paint['fill-color'] = '#DFE5EB';
        layer.paint['fill-outline-color'] = '#CFD8E1';
      }
      if (id === 'building-3d') {
        layer.paint['fill-extrusion-color'] = [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], 12],
          0, '#E9EEF3',
          20, '#E0E8F0',
          50, '#D4E0EC',
          120, '#C2D4E6',
          240, '#B0C8DF'
        ];
        layer.paint['fill-extrusion-opacity'] = buildingOpacity;
        layer.paint['fill-extrusion-vertical-gradient'] = true;
      }
    } else if (isNight) {
      // Calm night-driving palette with clear roads & subtle glass-lit 3D buildings
      if (id === 'background') layer.paint['background-color'] = '#0D1726';
      if (id === 'natural_earth') continue;
      if (id === 'park' || id === 'landcover_grass') layer.paint['fill-color'] = '#142D2B';
      if (id === 'landcover_wood') layer.paint['fill-color'] = '#112725';
      if (id === 'landuse_residential') layer.paint['fill-color'] = '#121E30';
      if (id === 'landuse_hospital') layer.paint['fill-color'] = '#251924';
      if (id === 'landuse_school') layer.paint['fill-color'] = '#1D2430';
      if (id === 'water') layer.paint['fill-color'] = '#0A2847';
      if (id === 'waterway_river' || id === 'waterway_other') layer.paint['line-color'] = '#0F3860';
      if (id === 'landcover_sand') layer.paint['fill-color'] = '#242731';
      if (id === 'aeroway_fill') layer.paint['fill-color'] = '#182436';

      if (id.endsWith('_casing') && (id.startsWith('road_') || id.startsWith('bridge_'))) {
        layer.paint['line-color'] = '#0A1220';
      }
      if (id === 'road_minor' || id === 'bridge_street' || id === 'road_service_track') {
        layer.paint['line-color'] = '#2C4160';
      }
      if (id === 'road_secondary_tertiary' || id === 'bridge_secondary_tertiary') {
        layer.paint['line-color'] = '#3A547A';
      }
      if (id === 'road_trunk_primary' || id === 'bridge_trunk_primary') {
        layer.paint['line-color'] = '#4D6B94';
      }
      if (id === 'road_motorway' || id === 'bridge_motorway') {
        layer.paint['line-color'] = '#5F80AD';
      }
      if (id === 'road_path_pedestrian') {
        layer.paint['line-color'] = '#1F314A';
      }
      if (id === 'building') {
        layer.paint['fill-color'] = '#1A283E';
        layer.paint['fill-outline-color'] = '#243855';
      }
      if (id === 'building-3d') {
        layer.paint['fill-extrusion-color'] = [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], 12],
          0, '#1D2F48',
          25, '#253B5B',
          60, '#2E4970',
          140, '#395B8A',
          260, '#466DA3'
        ];
        layer.paint['fill-extrusion-opacity'] = navActive ? 0.62 : 0.85;
        layer.paint['fill-extrusion-vertical-gradient'] = true;
      }
    } else if (isSat) {
      // Hybrid real satellite photography + crisp translucent road overlay & labels
      if (id === 'background') {
        newLayers.push(layer);
        newLayers.push({
          id: 'esri-satellite-layer',
          type: 'raster',
          source: 'esri-satellite',
          paint: { 'raster-fade-duration': 200 }
        });
        continue;
      }
      if (
        id === 'natural_earth' ||
        id === 'park' ||
        id === 'park_outline' ||
        id.startsWith('landuse_') ||
        id.startsWith('landcover_') ||
        id === 'water' ||
        id === 'building' ||
        id === 'aeroway_fill' ||
        id === 'road_area_pattern'
      ) {
        continue; // Show real satellite ground instead!
      }
      if (id.startsWith('road_') || id.startsWith('bridge_')) {
        layer.paint = layer.paint || {};
        if (id.endsWith('_casing')) {
          layer.paint['line-color'] = 'rgba(15, 23, 42, 0.55)';
        } else if (layer.type === 'line') {
          layer.paint['line-opacity'] = 0.52;
        }
      }
      if (id === 'building-3d') {
        layer.paint['fill-extrusion-color'] = '#E2E8F0';
        layer.paint['fill-extrusion-opacity'] = 0.28;
        layer.paint['fill-extrusion-vertical-gradient'] = true;
      }
    }

    // Ensure 3D buildings appear from zoom 14.2 upward with clean height
    if (id === 'building-3d') {
      layer.minzoom = 14.0;
    }

    newLayers.push(layer);
  }

  style.layers = newLayers;
  return style;
}

// Inject crisp route, alternate routes, completed trail, directional chevrons, and turn highlight layers
export function addRouteLayers(map) {
  if (!map.hasImage('route-chevron')) {
    const img = createChevronImageData('#FFFFFF', 64);
    map.addImage('route-chevron', img, { pixelRatio: 2 });
  }

  const emptyFC = { type: 'FeatureCollection', features: [] };

  const plainSources = ['gps-accuracy', 'nearby-radius', 'nearby-pois', 'saved-places'];
  for (const s of plainSources) {
    if (!map.getSource(s)) {
      map.addSource(s, { type: 'geojson', data: emptyFC });
    }
  }

  const sources = ['route-alts', 'route-active', 'route-completed', 'route-turn-focus'];
  for (const s of sources) {
    if (!map.getSource(s)) {
      map.addSource(s, { type: 'geojson', data: emptyFC, lineMetrics: true });
    }
  }

  // Insert route ribbons BELOW 3D buildings? No! Insert slightly above roads & BELOW labels so street names stay readable!
  const layers = map.getStyle().layers || [];
  let beforeId = undefined;
  let defaultFont = null;
  for (const l of layers) {
    if (!defaultFont && l.type === 'symbol' && l.layout && Array.isArray(l.layout['text-font'])) {
      defaultFont = l.layout['text-font'];
    }
    if (!beforeId && (l.id.startsWith('highway-name') || l.id.startsWith('label_'))) {
      beforeId = l.id;
    }
  }

  // 5km nearby POI search radius ring
  if (!map.getLayer('nearby-radius-fill')) {
    map.addLayer(
      {
        id: 'nearby-radius-fill',
        type: 'fill',
        source: 'nearby-radius',
        paint: {
          'fill-color': '#EA580C',
          'fill-opacity': 0.05
        }
      },
      beforeId
    );
  }
  if (!map.getLayer('nearby-radius-line')) {
    map.addLayer(
      {
        id: 'nearby-radius-line',
        type: 'line',
        source: 'nearby-radius',
        paint: {
          'line-color': '#EA580C',
          'line-width': 1.5,
          'line-dasharray': [3, 3],
          'line-opacity': 0.45
        }
      },
      beforeId
    );
  }

  // Real GPS accuracy circle (±m) on the ground
  if (!map.getLayer('gps-accuracy-fill')) {
    map.addLayer(
      {
        id: 'gps-accuracy-fill',
        type: 'fill',
        source: 'gps-accuracy',
        paint: {
          'fill-color': '#0284C7',
          'fill-opacity': 0.14
        }
      },
      beforeId
    );
  }
  if (!map.getLayer('gps-accuracy-stroke')) {
    map.addLayer(
      {
        id: 'gps-accuracy-stroke',
        type: 'line',
        source: 'gps-accuracy',
        paint: {
          'line-color': '#0284C7',
          'line-width': 1.8,
          'line-opacity': 0.58
        }
      },
      beforeId
    );
  }

  // Alternative routes (subtle gray-blue selectable paths)
  if (!map.getLayer('route-alts-casing')) {
    map.addLayer(
      {
        id: 'route-alts-casing',
        type: 'line',
        source: 'route-alts',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#64748B',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 7, 16, 11, 19, 15],
          'line-opacity': 0.45
        }
      },
      beforeId
    );
  }
  if (!map.getLayer('route-alts-line')) {
    map.addLayer(
      {
        id: 'route-alts-line',
        type: 'line',
        source: 'route-alts',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#CBD5E1',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4.5, 16, 7.5, 19, 11],
          'line-opacity': 0.92
        }
      },
      beforeId
    );
  }

  // Completed traveled path (muted cool gray behind vehicle)
  if (!map.getLayer('route-completed-line')) {
    map.addLayer(
      {
        id: 'route-completed-line',
        type: 'line',
        source: 'route-completed',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#94A3B8',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 10, 19, 14],
          'line-opacity': 0.72
        }
      },
      beforeId
    );
  }

  // Active route outer glow/casing
  if (!map.getLayer('route-active-glow')) {
    map.addLayer(
      {
        id: 'route-active-glow',
        type: 'line',
        source: 'route-active',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#0284C7',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 13, 16, 20, 19, 28],
          'line-opacity': 0.22,
          'line-blur': 4
        }
      },
      beforeId
    );
  }

  if (!map.getLayer('route-active-casing')) {
    map.addLayer(
      {
        id: 'route-active-casing',
        type: 'line',
        source: 'route-active',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#075985',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 8.5, 16, 13.5, 19, 19],
          'line-opacity': 0.96
        }
      },
      beforeId
    );
  }

  // Active route vibrant cerulean ribbon
  if (!map.getLayer('route-active-line')) {
    map.addLayer(
      {
        id: 'route-active-line',
        type: 'line',
        source: 'route-active',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#1A9CFF',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 6, 16, 10, 19, 14.5]
        }
      },
      beforeId
    );
  }

  // Crisp directional white chevrons along the road
  if (!map.getLayer('route-active-arrows')) {
    map.addLayer(
      {
        id: 'route-active-arrows',
        type: 'symbol',
        source: 'route-active',
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 56,
          'icon-image': 'route-chevron',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.34, 16, 0.48, 19, 0.62],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-rotation-alignment': 'map'
        },
        paint: {
          'icon-opacity': 0.95
        }
      },
      beforeId
    );
  }

  // Upcoming turn highlight ring on the road intersection
  if (!map.getLayer('route-turn-focus-ring')) {
    map.addLayer(
      {
        id: 'route-turn-focus-ring',
        type: 'circle',
        source: 'route-turn-focus',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 7, 17, 13, 19, 18],
          'circle-color': '#10B981',
          'circle-opacity': 0.25,
          'circle-stroke-width': 3,
          'circle-stroke-color': '#FFFFFF',
          'circle-pitch-alignment': 'map'
        }
      },
      beforeId
    );
  }

  // Nearby POIs within 5km (clickable dots + labels)
  if (!map.getLayer('nearby-pois-circle')) {
    map.addLayer({
      id: 'nearby-pois-circle',
      type: 'circle',
      source: 'nearby-pois',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5.5, 15, 8.5, 18, 10.5],
        'circle-color': '#EA580C',
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#FFFFFF'
      }
    });
  }
  if (defaultFont && !map.getLayer('nearby-pois-label')) {
    map.addLayer({
      id: 'nearby-pois-label',
      type: 'symbol',
      source: 'nearby-pois',
      layout: {
        'text-field': ['get', 'label'],
        'text-font': defaultFont,
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 15, 12],
        'text-offset': [0, 1.15],
        'text-anchor': 'top',
        'text-max-width': 12
      },
      paint: {
        'text-color': '#9A3412',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 2
      }
    });
  }

  // Saved addresses on the map (amber-gold star dots + labels)
  if (!map.getLayer('saved-places-circle')) {
    map.addLayer({
      id: 'saved-places-circle',
      type: 'circle',
      source: 'saved-places',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 6, 15, 8.5, 18, 10.5],
        'circle-color': '#D97706',
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#FFFFFF'
      }
    });
  }
  if (defaultFont && !map.getLayer('saved-places-label')) {
    map.addLayer({
      id: 'saved-places-label',
      type: 'symbol',
      source: 'saved-places',
      layout: {
        'text-field': ['get', 'label'],
        'text-font': defaultFont,
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 12.5],
        'text-offset': [0, 1.15],
        'text-anchor': 'top',
        'text-max-width': 14
      },
      paint: {
        'text-color': '#92400E',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 2
      }
    });
  }
}
