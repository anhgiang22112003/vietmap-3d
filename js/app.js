import { CITIES, VEHICLES, MAP_MODES, ESRI_SATELLITE_TILES } from './config.js';
import { buildMapStyle, addRouteLayers } from './mapStyles.js';
import { Vehicle3DLayer } from './vehicles3d.js';
import {
  fetchRoutes,
  sampleRouteAtDistance,
  splitRouteAtDistance,
  projectPointOntoRoute,
  normalizeAngleDiff,
  distanceMeters,
  formatDistance,
  formatDuration,
  formatArrivalClock
} from './routing.js';
import { searchPlaces, reverseGeocode, POI_CATEGORIES, searchNearbyPois, normalizeVnText, fetchNearbyAreaPhotos } from './geocoding.js';
import { voiceGuide } from './voice.js';

// ---------- Crisp Directional Maneuver SVG Icons ----------
function maneuverSvg(icon, size = 30) {
  const stroke = 'currentColor';
  switch (icon) {
    case 'left':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 20v-7a3 3 0 0 0-3-3H5"/><polyline points="9 6 5 10 9 14"/></svg>`;
    case 'sharp-left':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20V8L7 17"/><polyline points="7 11 7 17 13 17"/></svg>`;
    case 'slight-left':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 20v-6L7 5"/><polyline points="13 5 7 5 7 11"/></svg>`;
    case 'right':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 20v-7a3 3 0 0 1 3-3h7"/><polyline points="15 6 19 10 15 14"/></svg>`;
    case 'sharp-right':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20V8l9 9"/><polyline points="17 11 17 17 11 17"/></svg>`;
    case 'slight-right':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 20v-6l9-9"/><polyline points="11 5 17 5 17 11"/></svg>`;
    case 'uturn':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 20V9a5 5 0 0 0-10 0v8"/><polyline points="3 13 7 17 11 13"/></svg>`;
    case 'roundabout':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="11" r="4"/><path d="M12 15v6"/><path d="M12 7V3"/><polyline points="9 5 12 2 15 5"/></svg>`;
    case 'arrive':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5" fill="${stroke}"/></svg>`;
    default:
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="20" x2="12" y2="5"/><polyline points="6 11 12 5 18 11"/></svg>`;
  }
}

const SAVED_PLACES_KEY = 'vietmap_saved_places_v1';
const POI_RADIUS_KEY = 'vietmap_poi_radius_v1';

function loadSavedPlaces() {
  try {
    const raw = localStorage.getItem(SAVED_PLACES_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// ---------- App State ----------
const state = {
  cityId: 'hcm',
  vehicleId: 'motorbike',
  mapModeIdx: 0,
  is3D: true,
  mode: 'explore', // 'explore' | 'preview' | 'nav'
  origin: null,
  destination: null,
  routes: [],
  selectedRouteIdx: 0,
  // Live GPS navigation state
  lastBearing: 0,
  smoothBearing: 0,
  currentSpeedKmh: 0,
  followCamera: true,
  activeStepIdx: 0,
  spokenStages: new Set(),
  gpsWatchId: null,
  gpsCoords: null,
  activePoiKey: null,
  poiRadiusMeters: Number(localStorage.getItem(POI_RADIUS_KEY)) || 5000,
  nearbyPois: [],
  nearbyCenter: null,
  savedPlaces: loadSavedPlaces(),
  pendingSaveTarget: null,
  lastRerouteAt: 0,
  wakeLock: null
};

// ---------- DOM References ----------
const el = {
  topExploreUI: document.getElementById('topExploreUI'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  poiChipRow: document.getElementById('poiChipRow'),
  searchResults: document.getElementById('searchResults'),
  installIosBtn: document.getElementById('installIosBtn'),
  vehMotorbikeBtn: document.getElementById('vehMotorbikeBtn'),
  vehCarBtn: document.getElementById('vehCarBtn'),
  navBanner: document.getElementById('navBanner'),
  navMainCard: document.getElementById('navMainCard'),
  maneuverIconBox: document.getElementById('maneuverIconBox'),
  maneuverDist: document.getElementById('maneuverDist'),
  maneuverText: document.getElementById('maneuverText'),
  navThenPill: document.getElementById('navThenPill'),
  navThenText: document.getElementById('navThenText'),
  voiceBtn: document.getElementById('voiceBtn'),
  layerBtn: document.getElementById('layerBtn'),
  tiltBtn: document.getElementById('tiltBtn'),
  gpsBtn: document.getElementById('gpsBtn'),
  speedBubble: document.getElementById('speedBubble'),
  speedVal: document.getElementById('speedVal'),
  gpsAccuracyPill: document.getElementById('gpsAccuracyPill'),
  gpsAccuracyText: document.getElementById('gpsAccuracyText'),
  recenterBtn: document.getElementById('recenterBtn'),
  exploreSheet: document.getElementById('exploreSheet'),
  savedPlacesList: document.getElementById('savedPlacesList'),
  clearPoiPinsBtn: document.getElementById('clearPoiPinsBtn'),
  saveCurrentCenterBtn: document.getElementById('saveCurrentCenterBtn'),
  previewSheet: document.getElementById('previewSheet'),
  previewDestName: document.getElementById('previewDestName'),
  previewDestAddr: document.getElementById('previewDestAddr'),
  previewOriginLine: document.getElementById('previewOriginLine'),
  destSatCard: document.getElementById('destSatCard'),
  destSatStage: document.getElementById('destSatStage'),
  satStreetViewBtn: document.getElementById('satStreetViewBtn'),
  satZoomToggleBtn: document.getElementById('satZoomToggleBtn'),
  satExpandBtn: document.getElementById('satExpandBtn'),
  satModal: document.getElementById('satModal'),
  satModalTitle: document.getElementById('satModalTitle'),
  satModalSub: document.getElementById('satModalSub'),
  satModalStage: document.getElementById('satModalStage'),
  satModalZoomLabel: document.getElementById('satModalZoomLabel'),
  satModalStreetViewBtn: document.getElementById('satModalStreetViewBtn'),
  satNearbyPhotosWrap: document.getElementById('satNearbyPhotosWrap'),
  satNearbyPhotosRow: document.getElementById('satNearbyPhotosRow'),
  closeSatModalBtn: document.getElementById('closeSatModalBtn'),
  satSwitchMapBtn: document.getElementById('satSwitchMapBtn'),
  routeAltsRow: document.getElementById('routeAltsRow'),
  closePreviewBtn: document.getElementById('closePreviewBtn'),
  startGpsBtn: document.getElementById('startGpsBtn'),
  saveDestBtn: document.getElementById('saveDestBtn'),
  navSheet: document.getElementById('navSheet'),
  navEta: document.getElementById('navEta'),
  navMeta: document.getElementById('navMeta'),
  stepsToggleBtn: document.getElementById('stepsToggleBtn'),
  exitNavBtn: document.getElementById('exitNavBtn'),
  navSwapVehicleBtn: document.getElementById('navSwapVehicleBtn'),
  stepsModal: document.getElementById('stepsModal'),
  stepsListBody: document.getElementById('stepsListBody'),
  closeStepsBtn: document.getElementById('closeStepsBtn'),
  iosModal: document.getElementById('iosModal'),
  closeIosBtn: document.getElementById('closeIosBtn'),
  testVoiceBtn: document.getElementById('testVoiceBtn'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  settingVoiceToggleBtn: document.getElementById('settingVoiceToggleBtn'),
  settingTestVoiceBtn: document.getElementById('settingTestVoiceBtn'),
  setting3DToggleBtn: document.getElementById('setting3DToggleBtn'),
  settingSavedCount: document.getElementById('settingSavedCount'),
  clearSavedPlacesBtn: document.getElementById('clearSavedPlacesBtn'),
  savePlaceModal: document.getElementById('savePlaceModal'),
  closeSavePlaceBtn: document.getElementById('closeSavePlaceBtn'),
  savePlaceNameInput: document.getElementById('savePlaceNameInput'),
  savePlaceAddrPreview: document.getElementById('savePlaceAddrPreview'),
  confirmSavePlaceBtn: document.getElementById('confirmSavePlaceBtn'),
  toast: document.getElementById('toast')
};

// ---------- Helpers ----------
let toastTimer = null;
function showToast(msg, duration = 2600) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add('hidden'), duration);
}

function activeRoute() {
  return state.routes[state.selectedRouteIdx] || null;
}

function setUIMode(mode) {
  state.mode = mode;
  el.topExploreUI.classList.toggle('hidden', mode === 'nav');
  el.navBanner.classList.toggle('hidden', mode !== 'nav');
  el.exploreSheet.classList.toggle('hidden', mode !== 'explore');
  el.previewSheet.classList.toggle('hidden', mode !== 'preview');
  el.navSheet.classList.toggle('hidden', mode !== 'nav');
  el.speedBubble.classList.toggle('hidden', mode !== 'nav');
  if (mode !== 'nav') el.recenterBtn.classList.add('hidden');
}

// ---------- Map & 3D Vehicle Initialization ----------
const initialCity = CITIES[state.cityId];
const vehicleLayer = new Vehicle3DLayer();
vehicleLayer.lng = initialCity.center[0];
vehicleLayer.lat = initialCity.center[1];
vehicleLayer.bearing = initialCity.bearing;
vehicleLayer.setVehicleType(state.vehicleId);

let destMarker = null;
let originMarker = null;

function createPinMarker(kind) {
  const node = document.createElement('div');
  node.className = kind === 'dest' ? 'map-marker-dest' : 'map-marker-origin';
  return new window.maplibregl.Marker({ element: node, anchor: kind === 'dest' ? 'bottom' : 'center' });
}

let map;

async function initMap() {
  const initialStyle = await buildMapStyle(MAP_MODES[state.mapModeIdx].id, { navActive: false });

  map = new window.maplibregl.Map({
    container: 'map',
    style: initialStyle,
    center: initialCity.center,
    zoom: initialCity.zoom,
    pitch: initialCity.pitch,
    bearing: initialCity.bearing,
    maxPitch: 72,
    antialias: true,
    attributionControl: true
  });

  // Expose map safely for inspection/debugging if needed
  window.__vietmap = map;
  window.__vehicleLayer = vehicleLayer;

  map.on('load', () => {
    addRouteLayers(map);
    if (!map.getLayer(vehicleLayer.id)) {
      map.addLayer(vehicleLayer);
    }
    refreshRouteLayers();
  });

  // Pause auto-follow camera when user manually drags/zooms during navigation
  map.on('dragstart', () => {
    if (state.mode === 'nav' && state.followCamera) {
      state.followCamera = false;
      el.recenterBtn.classList.remove('hidden');
    }
  });
  map.on('rotatestart', (e) => {
    if (e.originalEvent && state.mode === 'nav' && state.followCamera) {
      state.followCamera = false;
      el.recenterBtn.classList.remove('hidden');
    }
  });

  // Tap map anywhere to pick a destination and calculate real roads
  map.on('click', async (e) => {
    if (state.mode === 'nav') return;

    // 1. Click a nearby 5km POI dot on the map -> popup + 1-tap route
    const poiHits = map.getLayer('nearby-pois-circle')
      ? map.queryRenderedFeatures(e.point, { layers: ['nearby-pois-circle'] })
      : [];
    if (poiHits && poiHits.length) {
      const props = poiHits[0].properties || {};
      const coords = poiHits[0].geometry?.coordinates;
      if (coords) {
        const item = state.nearbyPois[props.idx] || {
          name: props.label || 'Địa điểm',
          subtitle: props.subtitle || '',
          lng: coords[0],
          lat: coords[1]
        };
        openPoiPopup(item, props.dist || '');
        return;
      }
    }

    // 2. Click a saved place star dot on the map -> popup + 1-tap route
    const savedHits = map.getLayer('saved-places-circle')
      ? map.queryRenderedFeatures(e.point, { layers: ['saved-places-circle'] })
      : [];
    if (savedHits && savedHits.length) {
      const props = savedHits[0].properties || {};
      const found = state.savedPlaces.find((p) => p.id === props.id);
      if (found) {
        openPoiPopup(found, 'Địa điểm đã lưu');
        return;
      }
    }

    // 3. Allow clicking an alternate route line to switch quickly
    const altHits = map.queryRenderedFeatures(e.point, { layers: ['route-alts-line', 'route-alts-casing'] });
    if (altHits && altHits.length && state.mode === 'preview') {
      const idx = altHits[0].properties?.routeIdx;
      if (Number.isInteger(idx) && state.routes[idx]) {
        state.selectedRouteIdx = idx;
        renderPreviewSheet();
        refreshRouteLayers();
        return;
      }
    }

    const { lng, lat } = e.lngLat;
    showToast('Đang xác định địa điểm...');
    const place = await reverseGeocode(lng, lat);
    const origin = state.origin || {
      name: `Vị trí của ${CITIES[state.cityId].name}`,
      lng: vehicleLayer.lng,
      lat: vehicleLayer.lat
    };
    await planRoute(origin, place);
  });

  for (const lyr of ['nearby-pois-circle', 'saved-places-circle']) {
    map.on('mouseenter', lyr, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', lyr, () => {
      map.getCanvas().style.cursor = '';
    });
  }

  // Ensure route ribbons, chevrons, markers, POIs, saved places, and 3D vehicle survive style switches cleanly
  map.on('style.load', () => {
    addRouteLayers(map);
    if (!map.getLayer(vehicleLayer.id)) {
      map.addLayer(vehicleLayer);
    }
    refreshRouteLayers(null);
    if (state.gpsCoords) {
      updateGpsAccuracy(state.gpsCoords.lng, state.gpsCoords.lat, state.gpsCoords.accuracy);
    }
    refreshSavedPlacesLayer();
    if (state.nearbyPois.length && state.nearbyCenter) {
      showNearbyPoisOnMap(state.nearbyPois, state.nearbyCenter, state.poiRadiusMeters, false);
    }
  });

  renderSavedPlaces();
  refreshSavedPlacesLayer();
}

// ---------- GPS Accuracy Circle (±m) ----------
function buildAccuracyCircleGeoJSON(lng, lat, radiusMeters, steps = 48) {
  const clamped = Math.max(4, Math.min(Number(radiusMeters) || 0, 2500));
  const earthRadius = 6371000;
  const latRad = (lat * Math.PI) / 180;
  const dLat = (clamped / earthRadius) * (180 / Math.PI);
  const dLng = dLat / Math.max(0.15, Math.cos(latRad));
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } }]
  };
}

function updateGpsAccuracy(lng, lat, accuracyMeters) {
  const acc = Number.isFinite(accuracyMeters) && accuracyMeters > 0 ? accuracyMeters : 15;
  state.gpsCoords = { lng, lat, accuracy: acc, updatedAt: Date.now() };

  if (map && map.getSource('gps-accuracy')) {
    map.getSource('gps-accuracy').setData(buildAccuracyCircleGeoJSON(lng, lat, acc));
  }

  const rounded = Math.round(acc);
  el.gpsAccuracyText.textContent = `GPS ±${rounded} m`;
  el.gpsAccuracyPill.classList.remove('hidden', 'accuracy-good', 'accuracy-mid', 'accuracy-low');
  if (acc <= 20) {
    el.gpsAccuracyPill.classList.add('accuracy-good');
  } else if (acc <= 60) {
    el.gpsAccuracyPill.classList.add('accuracy-mid');
  } else {
    el.gpsAccuracyPill.classList.add('accuracy-low');
  }
}

function clearGpsAccuracy() {
  state.gpsCoords = null;
  if (map && map.getSource('gps-accuracy')) {
    map.getSource('gps-accuracy').setData({ type: 'FeatureCollection', features: [] });
  }
  el.gpsAccuracyPill.classList.add('hidden');
}

// ---------- Markers & Route Drawing ----------
function updateMarkers() {
  if (state.destination) {
    if (!destMarker) destMarker = createPinMarker('dest');
    destMarker.setLngLat([state.destination.lng, state.destination.lat]).addTo(map);
  } else if (destMarker) {
    destMarker.remove();
  }

  if (state.origin && state.mode === 'preview') {
    if (!originMarker) originMarker = createPinMarker('origin');
    originMarker.setLngLat([state.origin.lng, state.origin.lat]).addTo(map);
  } else if (originMarker) {
    originMarker.remove();
  }
}

function refreshRouteLayers(splitDist = null) {
  if (!map || !map.getSource('route-active')) return;
  const emptyFC = { type: 'FeatureCollection', features: [] };
  const active = activeRoute();

  if (!active) {
    map.getSource('route-alts').setData(emptyFC);
    map.getSource('route-active').setData(emptyFC);
    map.getSource('route-completed').setData(emptyFC);
    map.getSource('route-turn-focus').setData(emptyFC);
    return;
  }

  // Alternate routes (only visible in preview mode)
  const altFeatures =
    state.mode === 'preview'
      ? state.routes
          .map((r, i) => ({ r, i }))
          .filter((x) => x.i !== state.selectedRouteIdx)
          .map(({ r, i }) => ({
            type: 'Feature',
            properties: { routeIdx: i },
            geometry: { type: 'LineString', coordinates: r.coordinates }
          }))
      : [];
  map.getSource('route-alts').setData({ type: 'FeatureCollection', features: altFeatures });

  if (state.mode === 'nav' && splitDist !== null) {
    const { completed, remaining } = splitRouteAtDistance(active, splitDist);
    map.getSource('route-completed').setData({
      type: 'FeatureCollection',
      features: completed.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: completed } }] : []
    });
    map.getSource('route-active').setData({
      type: 'FeatureCollection',
      features: remaining.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: remaining } }] : []
    });
  } else {
    map.getSource('route-completed').setData(emptyFC);
    map.getSource('route-active').setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: active.coordinates } }]
    });
  }

  // Highlight upcoming maneuver intersection ring
  const nextStep = active.steps[Math.min(state.activeStepIdx, active.steps.length - 1)];
  if (state.mode === 'nav' && nextStep && nextStep.coord) {
    map.getSource('route-turn-focus').setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: nextStep.coord } }]
    });
  } else {
    map.getSource('route-turn-focus').setData(emptyFC);
  }
}

function fitRouteBounds(route) {
  if (!route || !route.coordinates.length) return;
  const bounds = new window.maplibregl.LngLatBounds();
  for (const c of route.coordinates) bounds.extend(c);
  map.fitBounds(bounds, {
    padding: { top: 155, bottom: 265, left: 48, right: 56 },
    pitch: state.is3D ? 48 : 0,
    bearing: 0,
    duration: 900,
    maxZoom: 17.4
  });
}

// ---------- Nearby 5km POIs & Saved Places on Map ----------
let activePoiPopup = null;

function openPoiPopup(place, metaText = '') {
  if (!map || !place) return;
  if (activePoiPopup) activePoiPopup.remove();

  const wrap = document.createElement('div');
  wrap.className = 'poi-popup-card';
  const titleEl = document.createElement('div');
  titleEl.className = 'poi-popup-title';
  titleEl.textContent = place.name || 'Địa điểm';

  const subEl = document.createElement('div');
  subEl.className = 'poi-popup-sub';
  subEl.textContent = [metaText, place.subtitle].filter(Boolean).join(' · ') || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`;

  const btn = document.createElement('button');
  btn.className = 'poi-popup-btn';
  btn.type = 'button';
  btn.textContent = 'Chỉ đường tới đây';
  btn.addEventListener('click', async () => {
    voiceGuide.unlockAudio();
    if (activePoiPopup) {
      activePoiPopup.remove();
      activePoiPopup = null;
    }
    const origin = state.gpsCoords
      ? { name: 'Vị trí của tôi', lng: state.gpsCoords.lng, lat: state.gpsCoords.lat }
      : state.origin || {
          name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
          lng: vehicleLayer.lng,
          lat: vehicleLayer.lat
        };
    await planRoute(origin, place);
  });

  wrap.append(titleEl, subEl, btn);
  activePoiPopup = new window.maplibregl.Popup({ offset: 14, closeButton: true })
    .setLngLat([place.lng, place.lat])
    .setDOMContent(wrap)
    .addTo(map);

  if (place.needsReverseAddr || !place.subtitle) {
    reverseGeocode(place.lng, place.lat).then((geo) => {
      if (geo && geo.subtitle) {
        place.subtitle = geo.subtitle;
        place.needsReverseAddr = false;
        subEl.textContent = [metaText, geo.subtitle].filter(Boolean).join(' · ');
      }
    });
  }
}

function showNearbyPoisOnMap(list, center, radiusMeters, fitView = true) {
  state.nearbyPois = list || [];
  state.nearbyCenter = center || null;
  if (!map) return;

  if (map.getSource('nearby-radius')) {
    if (center) {
      map.getSource('nearby-radius').setData(buildAccuracyCircleGeoJSON(center.lng, center.lat, radiusMeters, 64));
    } else {
      map.getSource('nearby-radius').setData({ type: 'FeatureCollection', features: [] });
    }
  }

  if (map.getSource('nearby-pois')) {
    const features = state.nearbyPois.map((item, idx) => ({
      type: 'Feature',
      properties: {
        idx,
        label: item.name,
        subtitle: item.subtitle || '',
        dist: formatDistance(item.distanceMeters)
      },
      geometry: { type: 'Point', coordinates: [item.lng, item.lat] }
    }));
    map.getSource('nearby-pois').setData({ type: 'FeatureCollection', features });
  }

  if (el.clearPoiPinsBtn) {
    el.clearPoiPinsBtn.classList.toggle('hidden', state.nearbyPois.length === 0 && !center);
  }

  if (fitView && state.nearbyPois.length > 0) {
    const bounds = new window.maplibregl.LngLatBounds();
    if (center) bounds.extend([center.lng, center.lat]);
    for (const item of state.nearbyPois) bounds.extend([item.lng, item.lat]);
    map.fitBounds(bounds, {
      padding: { top: 210, bottom: 185, left: 42, right: 56 },
      pitch: state.is3D ? 40 : 0,
      maxZoom: 15.6,
      duration: 850
    });
  }
}

function clearNearbyPoisOnMap() {
  state.nearbyPois = [];
  state.nearbyCenter = null;
  if (activePoiPopup) {
    activePoiPopup.remove();
    activePoiPopup = null;
  }
  if (map && map.getSource('nearby-pois')) {
    map.getSource('nearby-pois').setData({ type: 'FeatureCollection', features: [] });
  }
  if (map && map.getSource('nearby-radius')) {
    map.getSource('nearby-radius').setData({ type: 'FeatureCollection', features: [] });
  }
  if (el.clearPoiPinsBtn) el.clearPoiPinsBtn.classList.add('hidden');
}

function persistSavedPlaces() {
  try {
    localStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(state.savedPlaces));
  } catch {
    // Ignore storage quota errors
  }
}

function refreshSavedPlacesLayer() {
  if (el.settingSavedCount) {
    el.settingSavedCount.textContent = String(state.savedPlaces.length);
  }
  if (!map || !map.getSource('saved-places')) return;
  const features = state.savedPlaces.map((p) => ({
    type: 'Feature',
    properties: { id: p.id, label: p.name },
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] }
  }));
  map.getSource('saved-places').setData({ type: 'FeatureCollection', features });
}

function renderSavedPlaces() {
  if (!el.savedPlacesList) return;
  el.savedPlacesList.innerHTML = '';

  if (!state.savedPlaces.length) {
    el.savedPlacesList.innerHTML = `
      <div class="saved-empty">
        Chưa có địa chỉ đã lưu. Chạm bản đồ hoặc tìm đường bất kỳ rồi bấm <strong>Lưu địa chỉ</strong> — sau đó gõ tên vào ô tìm kiếm để đi nhanh.
      </div>
    `;
    return;
  }

  for (const place of state.savedPlaces) {
    const wrap = document.createElement('div');
    wrap.className = 'saved-item-wrap';

    const btn = document.createElement('button');
    btn.className = 'quick-route-btn';
    btn.innerHTML = `
      <div class="qr-left">
        <div class="qr-icon saved-star">★</div>
        <div style="min-width:0;">
          <div class="qr-title">${place.name}</div>
          <div class="qr-sub">${place.subtitle || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}</div>
        </div>
      </div>
      <span class="qr-tag">Đi ngay</span>
    `;
    btn.addEventListener('click', () => {
      voiceGuide.unlockAudio();
      const origin = state.gpsCoords
        ? { name: 'Vị trí của tôi', lng: state.gpsCoords.lng, lat: state.gpsCoords.lat }
        : state.origin || {
            name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
            lng: vehicleLayer.lng,
            lat: vehicleLayer.lat
          };
      planRoute(origin, place);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'saved-del-btn';
    delBtn.type = 'button';
    delBtn.title = 'Xóa địa chỉ đã lưu';
    delBtn.setAttribute('aria-label', 'Xóa địa chỉ');
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      state.savedPlaces = state.savedPlaces.filter((p) => p.id !== place.id);
      persistSavedPlaces();
      renderSavedPlaces();
      refreshSavedPlacesLayer();
      showToast('Đã xóa địa chỉ đã lưu.');
    });

    wrap.append(btn, delBtn);
    el.savedPlacesList.appendChild(wrap);
  }
}

function openSavePlaceModal(targetPlace) {
  if (!targetPlace) return;
  state.pendingSaveTarget = targetPlace;
  el.savePlaceNameInput.value = targetPlace.name || '';
  el.savePlaceAddrPreview.textContent =
    targetPlace.subtitle || `${targetPlace.lat.toFixed(5)}, ${targetPlace.lng.toFixed(5)}`;
  el.savePlaceModal.classList.remove('hidden');
  setTimeout(() => el.savePlaceNameInput.focus(), 60);
}

function switchCity(cityId) {
  if (!CITIES[cityId]) return;
  state.cityId = cityId;
  document.querySelectorAll('[data-city]').forEach((b) => {
    b.classList.toggle('active', b.dataset.city === cityId);
  });
  const city = CITIES[cityId];
  state.origin = null;
  state.destination = null;
  state.routes = [];
  updateMarkers();
  refreshRouteLayers();
  setUIMode('explore');
  renderSavedPlaces();

  vehicleLayer.updatePose({
    lng: city.center[0],
    lat: city.center[1],
    bearing: city.bearing,
    speedKmh: 0,
    leanAngle: 0,
    braking: false
  });
  map.flyTo({
    center: city.center,
    zoom: city.zoom,
    pitch: state.is3D ? city.pitch : 0,
    bearing: city.bearing,
    duration: 1100
  });
}

// ---------- Satellite Area Preview (Esri World Imagery) ----------
let satCardZoom = 17;
let satModalZoom = 17;

function renderSatelliteStage(stageEl, lng, lat, zoom = 17) {
  if (!stageEl || !Number.isFinite(lng) || !Number.isFinite(lat)) return;
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const xFloat = ((lng + 180) / 360) * n;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const px = (xFloat - tileX) * 256;
  const py = (yFloat - tileY) * 256;
  const targetX = 256 + px;
  const targetY = 256 + py;

  const grid = document.createElement('div');
  grid.className = 'sat-tile-grid';
  grid.style.transform = `translate(${-targetX.toFixed(1)}px, ${-targetY.toFixed(1)}px)`;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ((tileX + dx) % n + n) % n;
      const ty = Math.max(0, Math.min(n - 1, tileY + dy));
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'eager';
      img.decoding = 'async';
      img.src = ESRI_SATELLITE_TILES.replace('{z}', String(zoom))
        .replace('{y}', String(ty))
        .replace('{x}', String(tx));
      grid.appendChild(img);
    }
  }

  stageEl.innerHTML = '';
  stageEl.appendChild(grid);
}

function updateDestSatellitePreview(dest) {
  if (!el.destSatCard || !el.destSatStage) return;
  if (!dest || !Number.isFinite(dest.lng) || !Number.isFinite(dest.lat)) {
    el.destSatCard.classList.add('hidden');
    return;
  }
  el.destSatCard.classList.remove('hidden');
  renderSatelliteStage(el.destSatStage, dest.lng, dest.lat, satCardZoom);
  if (el.satZoomToggleBtn) {
    el.satZoomToggleBtn.textContent = satCardZoom >= 18 ? 'Rộng hơn' : 'Gần hơn';
  }
}

function openStreetViewAt(dest) {
  if (!dest || !Number.isFinite(dest.lat) || !Number.isFinite(dest.lng)) return;
  const url = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${dest.lat},${dest.lng}`;
  if (isExpoWebView()) {
    postToExpo({ type: 'OPEN_URL', url });
    return;
  }
  window.open(url, '_blank', 'noopener');
}

function openSatelliteModal(dest, zoom = 17) {
  if (!dest || !el.satModal || !el.satModalStage) return;
  satModalZoom = zoom;
  if (el.satModalTitle) el.satModalTitle.textContent = dest.name || 'Ảnh vệ tinh khu vực';
  if (el.satModalSub) {
    el.satModalSub.textContent = dest.subtitle || `${dest.lat.toFixed(5)}, ${dest.lng.toFixed(5)}`;
  }
  if (el.satModalZoomLabel) el.satModalZoomLabel.textContent = `Vệ tinh · Mức ${satModalZoom}x`;
  document.querySelectorAll('[data-sat-zoom]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.satZoom) === satModalZoom);
  });
  renderSatelliteStage(el.satModalStage, dest.lng, dest.lat, satModalZoom);
  el.satModal.classList.remove('hidden');

  if (el.satNearbyPhotosWrap && el.satNearbyPhotosRow) {
    el.satNearbyPhotosWrap.classList.add('hidden');
    el.satNearbyPhotosRow.innerHTML = '';
    fetchNearbyAreaPhotos(dest.lng, dest.lat).then((photos) => {
      if (state.destination !== dest || !photos.length) return;
      el.satNearbyPhotosRow.innerHTML = '';
      for (const ph of photos) {
        const a = document.createElement('a');
        a.className = 'sat-photo-thumb';
        a.href = ph.fullUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.title = ph.title || 'Ảnh thực tế quanh khu vực';
        const img = document.createElement('img');
        img.src = ph.thumbUrl;
        img.alt = ph.title || 'Ảnh khu vực';
        img.loading = 'lazy';
        a.appendChild(img);
        el.satNearbyPhotosRow.appendChild(a);
      }
      el.satNearbyPhotosWrap.classList.remove('hidden');
    });
  }
}

// ---------- Routing & Preview ----------
async function planRoute(origin, destination) {
  stopNavigation(false);
  state.origin = origin;
  state.destination = destination;
  state.routes = [];
  state.selectedRouteIdx = 0;

  setUIMode('preview');
  satCardZoom = 17;
  el.previewDestName.textContent = destination.name || 'Điểm đến';
  if (el.previewDestAddr) {
    el.previewDestAddr.textContent = destination.subtitle || 'Đang xác định địa chỉ...';
  }
  el.previewOriginLine.textContent = `Từ ${origin.name || 'điểm xuất phát'} · Đang tìm đường thật (${VEHICLES[state.vehicleId].label})...`;
  el.routeAltsRow.innerHTML = '';
  updateMarkers();
  updateDestSatellitePreview(destination);

  if (!destination.subtitle || destination.needsReverseAddr) {
    reverseGeocode(destination.lng, destination.lat).then((geo) => {
      if (state.destination === destination && geo && geo.subtitle) {
        destination.subtitle = geo.subtitle;
        destination.needsReverseAddr = false;
        if (el.previewDestAddr) el.previewDestAddr.textContent = geo.subtitle;
        if (el.satModalSub && !el.satModal?.classList.contains('hidden')) {
          el.satModalSub.textContent = geo.subtitle;
        }
      }
    });
  }

  try {
    const routes = await fetchRoutes(origin, destination, state.vehicleId);
    state.routes = routes;
    state.selectedRouteIdx = 0;

    // Place 3D vehicle right at the start of the route facing forward!
    const sample = sampleRouteAtDistance(routes[0], 0);
    state.smoothBearing = sample.bearing;
    state.lastBearing = sample.bearing;
    vehicleLayer.updatePose({
      lng: sample.lng,
      lat: sample.lat,
      bearing: sample.bearing,
      speedKmh: 0,
      leanAngle: 0,
      braking: false
    });

    renderPreviewSheet();
    refreshRouteLayers();
    fitRouteBounds(routes[0]);
  } catch (err) {
    showToast(err.message || 'Không tính được đường đi');
    el.previewOriginLine.textContent = 'Không tìm thấy tuyến đường, hãy thử điểm khác.';
  }
}

function renderPreviewSheet() {
  const veh = VEHICLES[state.vehicleId];
  const srcName = activeRoute()?.source || '';
  el.previewDestName.textContent = state.destination?.name || 'Điểm đến';
  if (el.previewDestAddr) {
    el.previewDestAddr.textContent = state.destination?.subtitle || '';
  }
  el.previewOriginLine.textContent = `Từ ${state.origin?.name || 'vị trí hiện tại'} · ${veh.label}${srcName ? ` · Dữ liệu ${srcName}` : ''}`;

  el.routeAltsRow.innerHTML = '';

  let fastestIdx = 0;
  let shortestIdx = 0;
  state.routes.forEach((r, idx) => {
    if (r.duration < state.routes[fastestIdx].duration) fastestIdx = idx;
    if (r.distance < state.routes[shortestIdx].distance) shortestIdx = idx;
  });

  state.routes.forEach((r, idx) => {
    const card = document.createElement('button');
    card.className = `alt-card${idx === state.selectedRouteIdx ? ' selected' : ''}`;
    const isFastest = idx === fastestIdx;
    const isShortest = idx === shortestIdx;
    let badgesHtml = '';
    if (isFastest) {
      badgesHtml += `<span class="alt-badge badge-fastest">Nhanh nhất</span>`;
    }
    if (isShortest) {
      badgesHtml += `<span class="alt-badge badge-shortest">Ngắn nhất</span>`;
    }
    if (!isFastest && !isShortest) {
      badgesHtml += `<span class="alt-badge badge-alt">Tuyến ${idx + 1}</span>`;
    }
    const kmText = `${(r.distance / 1000).toFixed(1).replace('.', ',')} km`;
    card.innerHTML = `
      <div class="alt-badges">${badgesHtml}</div>
      <div class="alt-eta">${formatDuration(r.duration)}</div>
      <div class="alt-meta">${kmText}</div>
    `;
    card.addEventListener('click', () => {
      state.selectedRouteIdx = idx;
      renderPreviewSheet();
      refreshRouteLayers();
      fitRouteBounds(r);
    });
    el.routeAltsRow.appendChild(card);
  });
}

// ---------- Turn-by-Turn & Voice Guidance ----------
function updateGuidanceUI(route, alongDist, speedKmh) {
  const steps = route.steps || [];
  if (!steps.length) return;

  // Determine the next upcoming maneuver ahead of our current distance
  let nextIdx = state.activeStepIdx;
  while (nextIdx < steps.length - 1 && alongDist >= steps[nextIdx].atDistance - 10) {
    nextIdx++;
  }
  const prevIdx = state.activeStepIdx;
  state.activeStepIdx = nextIdx;

  const nextStep = steps[nextIdx];
  const distToNext = Math.max(0, nextStep.atDistance - alongDist);

  el.maneuverIconBox.innerHTML = maneuverSvg(nextStep.icon, 32);
  el.maneuverDist.textContent = formatDistance(distToNext);
  el.maneuverText.textContent = nextStep.text;

  // "Sau đó:" preview pill
  const afterStep = steps[nextIdx + 1];
  if (afterStep && distToNext < 600) {
    el.navThenPill.classList.remove('hidden');
    el.navThenText.textContent = afterStep.text;
  } else {
    el.navThenPill.classList.add('hidden');
  }

  // Remaining ETA & distance
  const remaining = Math.max(0, route.distance - alongDist);
  const ratio = route.distance > 0 ? remaining / route.distance : 0;
  const remSeconds = route.duration * ratio;
  el.navEta.textContent = formatDuration(remSeconds);
  el.navMeta.textContent = `${formatDistance(remaining)} · Đến ${formatArrivalClock(remSeconds)}`;
  el.speedVal.textContent = Math.round(speedKmh);

  // Refresh turn ring highlight when step advances
  if (prevIdx !== nextIdx) {
    refreshRouteLayers(alongDist);
  }

  // Multi-stage Vietnamese voice prompts (like Google Maps!)
  if (nextIdx > 0 && nextIdx < steps.length - 1) {
    const speakAction = nextStep.text;
    const key350 = `${nextIdx}-350`;
    const key90 = `${nextIdx}-90`;
    const keyNow = `${nextIdx}-now`;

    if (distToNext <= 380 && distToNext > 250 && !state.spokenStages.has(key350)) {
      state.spokenStages.add(key350);
      voiceGuide.speak(`Trong ${Math.round(distToNext / 50) * 50} mét, ${speakAction}`, {
        dedupeKey: key350,
        chime: false
      });
    } else if (distToNext <= 105 && distToNext > 45 && !state.spokenStages.has(key90)) {
      state.spokenStages.add(key90);
      voiceGuide.speak(`Chuẩn bị ${speakAction}`, {
        dedupeKey: key90,
        chime: true
      });
    } else if (distToNext <= 32 && !state.spokenStages.has(keyNow)) {
      state.spokenStages.add(keyNow);
      voiceGuide.speak(speakAction, {
        dedupeKey: keyNow,
        chime: true,
        interrupt: true
      });
    }
  }
}

// ---------- Real GPS Live Navigation ----------
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      state.wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

function postToExpo(payload) {
  if (typeof window !== 'undefined' && window.ReactNativeWebView) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

const isExpoWebView = () => typeof window !== 'undefined' && Boolean(window.ReactNativeWebView);

let pendingExpoGpsResolvers = [];

window.__expoReceiveGps = (payload) => {
  if (!payload || !Number.isFinite(payload.lng) || !Number.isFinite(payload.lat)) return;
  const { lng, lat, heading, speed, accuracy } = payload;
  updateGpsAccuracy(lng, lat, accuracy);

  if (pendingExpoGpsResolvers.length > 0) {
    const resolvers = pendingExpoGpsResolvers;
    pendingExpoGpsResolvers = [];
    resolvers.forEach((r) => r({ lng, lat, accuracy, heading, speed }));
  }

  if (state.mode === 'nav') {
    handleLiveGpsSample({ lng, lat, heading, speed, accuracy });
  } else if (state.mode === 'explore') {
    vehicleLayer.updatePose({ lng, lat });
  }
};

function requestExpoGpsOnce(timeoutMs = 5500) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingExpoGpsResolvers = pendingExpoGpsResolvers.filter((fn) => fn !== done);
      resolve(null);
    }, timeoutMs);
    const done = (coords) => {
      clearTimeout(timer);
      resolve(coords);
    };
    pendingExpoGpsResolvers.push(done);
    postToExpo({ type: 'REQUEST_GPS' });
  });
}

async function handleLiveGpsSample({ lng, lat, heading, speed, accuracy }) {
  updateGpsAccuracy(lng, lat, accuracy);
  const curRoute = activeRoute();
  if (!curRoute) return;

  const speedKmh = Number.isFinite(speed) && speed >= 0 ? speed * 3.6 : 0;
  const proj = projectPointOntoRoute(curRoute, lng, lat);

  // Automatic off-route recalculation like Google Maps!
  if (proj.offRouteMeters > 48 && Date.now() - state.lastRerouteAt > 12000 && state.destination) {
    state.lastRerouteAt = Date.now();
    voiceGuide.speak('Đang tính lại đường đi', { chime: true, chimeType: 'warn', interrupt: true });
    showToast('Đang tính lại tuyến đường mới...');
    try {
      const newRoutes = await fetchRoutes({ name: 'Vị trí hiện tại', lng, lat }, state.destination, state.vehicleId);
      state.routes = newRoutes;
      state.selectedRouteIdx = 0;
      state.activeStepIdx = Math.min(1, newRoutes[0].steps.length - 1);
      state.spokenStages.clear();
      refreshRouteLayers(0);
    } catch {
      // Keep current route
    }
    return;
  }

  const sampled = sampleRouteAtDistance(curRoute, proj.alongMeters);
  const targetBearing = Number.isFinite(heading) && heading >= 0 && speedKmh > 3 ? heading : sampled.bearing;
  const diff = normalizeAngleDiff(targetBearing, state.smoothBearing);
  state.smoothBearing = (state.smoothBearing + diff * 0.45 + 360) % 360;

  vehicleLayer.updatePose({
    lng,
    lat,
    bearing: state.smoothBearing,
    speedKmh,
    leanAngle: 0,
    braking: false
  });

  refreshRouteLayers(proj.alongMeters);
  updateGuidanceUI(curRoute, proj.alongMeters, speedKmh);

  if (proj.alongMeters >= curRoute.distance - 20) {
    voiceGuide.speak(`Bạn đã đến nơi: ${state.destination?.name || ''}`, { chime: true, chimeType: 'arrive', interrupt: true });
    showToast('🎉 Bạn đã đến điểm đến!', 4000);
    postToExpo({ type: 'HAPTIC', style: 'success' });
  }

  if (state.followCamera) {
    const veh = VEHICLES[state.vehicleId];
    map.easeTo({
      center: [lng, lat],
      zoom: veh.navZoom,
      pitch: state.is3D ? veh.navPitch : 0,
      bearing: state.smoothBearing,
      padding: { top: 205, bottom: 135, left: 0, right: 0 },
      duration: 550
    });
  }
}

function startGpsNavigation() {
  const route = activeRoute();
  if (!route) return;
  if (!isExpoWebView() && !navigator.geolocation) {
    showToast('Thiết bị không hỗ trợ định vị GPS (cần HTTPS và quyền vị trí).', 3600);
    return;
  }

  voiceGuide.unlockAudio();
  stopNavigation(false);
  requestWakeLock();

  state.followCamera = true;
  state.activeStepIdx = Math.min(1, route.steps.length - 1);
  state.spokenStages.clear();
  setUIMode('nav');
  applyNavBuildingClarity(true);
  refreshRouteLayers(0);

  postToExpo({ type: 'START_NAV' });
  postToExpo({ type: 'HAPTIC', style: 'medium' });

  showToast('Đang theo dõi vị trí GPS thực tế...');
  voiceGuide.speak(`Bắt đầu chỉ đường đến ${state.destination?.name || 'điểm đến'}`, { chime: true });

  if (isExpoWebView()) {
    return;
  }

  state.gpsWatchId = navigator.geolocation.watchPosition(
    async (pos) => {
      const { longitude: lng, latitude: lat, heading, speed, accuracy } = pos.coords;
      await handleLiveGpsSample({ lng, lat, heading, speed, accuracy });
    },
    (err) => {
      showToast('Không lấy được GPS. Hãy bật định vị và mở qua HTTPS.', 3600);
      console.warn('GPS error:', err);
    },
    { enableHighAccuracy: true, maximumAge: 1500, timeout: 10000 }
  );
}

function stopNavigation(returnToPreview = true) {
  postToExpo({ type: 'STOP_NAV' });
  if (state.gpsWatchId !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(state.gpsWatchId);
    state.gpsWatchId = null;
  }
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
  state.currentSpeedKmh = 0;
  vehicleLayer.updatePose({ speedKmh: 0, leanAngle: 0, braking: false });
  applyNavBuildingClarity(false);

  if (returnToPreview) {
    voiceGuide.reset();
    if (activeRoute()) {
      setUIMode('preview');
      map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
      refreshRouteLayers();
      fitRouteBounds(activeRoute());
    } else {
      setUIMode('explore');
      refreshRouteLayers();
    }
  }
}

function applyNavBuildingClarity(navActive) {
  try {
    if (map && map.getLayer('building-3d')) {
      const modeId = MAP_MODES[state.mapModeIdx].id;
      const op = modeId === 'satellite3d' ? 0.28 : navActive ? 0.64 : 0.86;
      map.setPaintProperty('building-3d', 'fill-extrusion-opacity', op);
    }
  } catch {
    // Ignore if layer not yet ready
  }
}

// ---------- Steps Modal ----------
function openStepsModal() {
  const route = activeRoute();
  if (!route) return;
  el.stepsListBody.innerHTML = '';
  route.steps.forEach((s, idx) => {
    const row = document.createElement('div');
    row.className = `step-row${idx === state.activeStepIdx ? ' current' : ''}`;
    row.innerHTML = `
      <div class="step-icon-mini">${maneuverSvg(s.icon, 18)}</div>
      <div style="flex:1; min-width:0;">
        <div class="step-text">${s.text}</div>
        <div class="step-dist">${s.distance > 0 ? formatDistance(s.distance) : 'Điểm đến'}</div>
      </div>
    `;
    row.addEventListener('click', () => {
      el.stepsModal.classList.add('hidden');
      if (s.coord) {
        state.followCamera = false;
        el.recenterBtn.classList.remove('hidden');
        map.flyTo({ center: s.coord, zoom: 18.2, pitch: state.is3D ? 55 : 0, duration: 700 });
      }
    });
    el.stepsListBody.appendChild(row);
  });
  el.stepsModal.classList.remove('hidden');
}

function clearActivePoiChip() {
  state.activePoiKey = null;
  if (el.poiChipRow) {
    el.poiChipRow.querySelectorAll('.poi-chip').forEach((b) => b.classList.remove('active'));
  }
}

async function getGpsOriginForPoi() {
  const freshGps = state.gpsCoords && Date.now() - state.gpsCoords.updatedAt < 45000;
  if (freshGps) {
    return {
      name: 'Vị trí của tôi',
      lng: state.gpsCoords.lng,
      lat: state.gpsCoords.lat,
      isRealGps: true
    };
  }

  if (isExpoWebView()) {
    const coords = await requestExpoGpsOnce(5500);
    if (coords) {
      state.origin = { name: 'Vị trí của tôi', lng: coords.lng, lat: coords.lat };
      vehicleLayer.updatePose({ lng: coords.lng, lat: coords.lat });
      map.flyTo({ center: [coords.lng, coords.lat], zoom: Math.max(map.getZoom(), 15.8), pitch: state.is3D ? 52 : 0, duration: 750 });
      return { name: 'Vị trí của tôi', lng: coords.lng, lat: coords.lat, isRealGps: true };
    }
    const fallback = state.origin || {
      name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
      lng: vehicleLayer.lng,
      lat: vehicleLayer.lat
    };
    return { ...fallback, isRealGps: false };
  }

  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      const c = map.getCenter();
      resolve({ name: `Vị trí hiện tại (${CITIES[state.cityId].name})`, lng: c.lng, lat: c.lat, isRealGps: false });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { longitude: lng, latitude: lat, accuracy } = pos.coords;
        state.origin = { name: 'Vị trí của tôi', lng, lat };
        vehicleLayer.updatePose({ lng, lat });
        updateGpsAccuracy(lng, lat, accuracy);
        map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 15.8), pitch: state.is3D ? 52 : 0, duration: 750 });
        resolve({ name: 'Vị trí của tôi', lng, lat, isRealGps: true });
      },
      () => {
        const fallback = state.origin || {
          name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
          lng: vehicleLayer.lng,
          lat: vehicleLayer.lat
        };
        resolve({ ...fallback, isRealGps: false });
      },
      { enableHighAccuracy: true, timeout: 5500, maximumAge: 15000 }
    );
  });
}

if (el.poiChipRow) {
  el.poiChipRow.addEventListener('click', async (e) => {
    const btn = e.target.closest('.poi-chip');
    if (!btn) return;
    const poiKey = btn.dataset.poi;
    if (!poiKey || !POI_CATEGORIES[poiKey]) return;

    if (state.activePoiKey === poiKey && !el.searchResults.classList.contains('hidden')) {
      clearActivePoiChip();
      el.searchResults.classList.add('hidden');
      return;
    }

    clearActivePoiChip();
    state.activePoiKey = poiKey;
    btn.classList.add('active');

    const radiusKm = (state.poiRadiusMeters / 1000).toFixed(state.poiRadiusMeters % 1000 === 0 ? 0 : 1).replace('.', ',');
    const catLabel = POI_CATEGORIES[poiKey].label;
    el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Đang định vị GPS & tìm ${catLabel.toLowerCase()} trong ${radiusKm} km...</div>`;
    el.searchResults.classList.remove('hidden');

    const origin = await getGpsOriginForPoi();
    if (state.activePoiKey !== poiKey) return;

    if (!origin.isRealGps) {
      showToast(`Chưa có GPS thật — đang tìm ${catLabel.toLowerCase()} trong ${radiusKm} km quanh tâm bản đồ.`);
    }

    const list = await searchNearbyPois(poiKey, origin, state.poiRadiusMeters);
    if (state.activePoiKey !== poiKey) return;

    showNearbyPoisOnMap(list, origin, state.poiRadiusMeters, true);

    el.searchResults.innerHTML = '';
    if (!list.length) {
      el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Không tìm thấy ${catLabel.toLowerCase()} nào trong bán kính ${radiusKm} km.</div>`;
      return;
    }

    const summaryBar = document.createElement('div');
    summaryBar.style.cssText = 'padding:8px 14px; font-size:12px; font-weight:700; color:var(--text-subtle); border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;';
    summaryBar.innerHTML = `<span>Đã ghim ${list.length} ${catLabel.toLowerCase()} trong ${radiusKm} km</span><span>Gần → xa</span>`;
    el.searchResults.appendChild(summaryBar);

    const subNodes = [];
    for (const item of list) {
      const row = document.createElement('button');
      row.className = 'search-result-item';
      const badge = document.createElement('div');
      badge.className = 'pin-badge';
      badge.innerHTML = maneuverSvg('arrive', 16);

      const textWrap = document.createElement('div');
      textWrap.style.cssText = 'min-width:0; flex:1;';
      const titleEl = document.createElement('div');
      titleEl.className = 'search-result-title';
      titleEl.textContent = item.name;
      const subEl = document.createElement('div');
      subEl.className = 'search-result-sub';
      subEl.textContent = item.subtitle || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`;
      textWrap.append(titleEl, subEl);

      const distEl = document.createElement('div');
      distEl.className = 'search-result-dist';
      distEl.textContent = formatDistance(item.distanceMeters);

      row.append(badge, textWrap, distEl);
      row.addEventListener('click', () => {
        voiceGuide.unlockAudio();
        clearActivePoiChip();
        el.searchResults.classList.add('hidden');
        el.searchInput.value = item.name;
        el.clearSearchBtn.classList.remove('hidden');
        el.searchInput.blur();
        planRoute(origin, item);
      });
      el.searchResults.appendChild(row);
      subNodes.push({ item, subEl });
    }

    // Lazily enrich full street address for top 4 POIs that lack OSM addr tags
    (async () => {
      let enriched = 0;
      for (const entry of subNodes) {
        if (state.activePoiKey !== poiKey || enriched >= 4) break;
        if (!entry.item.needsReverseAddr) continue;
        enriched++;
        const geo = await reverseGeocode(entry.item.lng, entry.item.lat);
        if (state.activePoiKey !== poiKey) break;
        if (geo && geo.subtitle) {
          entry.item.subtitle = geo.subtitle;
          entry.item.needsReverseAddr = false;
          entry.subEl.textContent = geo.subtitle;
        }
      }
    })();
  });
}

// ---------- Search Autocomplete (Saved Places + All Vietnam Places) ----------
function filterSavedPlaces(query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return state.savedPlaces.slice(0, 6);
  return state.savedPlaces.filter(
    (p) =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.subtitle || '').toLowerCase().includes(q)
  );
}

function renderSearchResultRow(item, isSaved = false) {
  const btn = document.createElement('button');
  btn.className = 'search-result-item';

  const badge = document.createElement('div');
  badge.className = `pin-badge${isSaved ? ' saved-badge' : ''}`;
  if (isSaved) badge.textContent = '★';
  else badge.innerHTML = maneuverSvg('arrive', 16);

  const textWrap = document.createElement('div');
  textWrap.style.cssText = 'min-width:0; flex:1;';
  const titleEl = document.createElement('div');
  titleEl.className = 'search-result-title';
  titleEl.textContent = item.name;
  const subEl = document.createElement('div');
  subEl.className = 'search-result-sub';
  subEl.textContent = item.subtitle || `${item.lat.toFixed(4)}, ${item.lng.toFixed(4)}`;
  textWrap.append(titleEl, subEl);

  btn.append(badge, textWrap);

  if (isSaved) {
    const tag = document.createElement('div');
    tag.className = 'search-result-dist';
    tag.textContent = 'Đã lưu';
    btn.appendChild(tag);
  } else if (Number.isFinite(item.distanceMeters)) {
    const dist = document.createElement('div');
    dist.className = 'search-result-dist';
    dist.textContent = formatDistance(item.distanceMeters);
    btn.appendChild(dist);
  }

  btn.addEventListener('click', () => {
    voiceGuide.unlockAudio();
    el.searchResults.classList.add('hidden');
    el.searchInput.value = item.name;
    el.clearSearchBtn.classList.remove('hidden');
    el.searchInput.blur();
    const origin = state.origin || {
      name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
      lng: vehicleLayer.lng,
      lat: vehicleLayer.lat
    };
    planRoute(origin, item);
  });
  return btn;
}

el.searchInput.addEventListener('focus', () => {
  if (el.searchInput.value.trim().length === 0 && state.savedPlaces.length > 0 && !state.activePoiKey) {
    el.searchResults.innerHTML = '';
    for (const saved of filterSavedPlaces('')) {
      el.searchResults.appendChild(renderSearchResultRow(saved, true));
    }
    el.searchResults.classList.remove('hidden');
  }
});

function searchVisibleMapLabels(query, bias) {
  if (!map || !map.getStyle()) return [];
  const qNorm = normalizeVnText(query);
  if (qNorm.length < 2) return [];

  const candidateLayers = ['poi_r1', 'poi_r7', 'poi_transit', 'airport', 'label_city', 'label_town', 'label_village', 'label_other']
    .filter((id) => Boolean(map.getLayer(id)));
  if (!candidateLayers.length) return [];

  let features = [];
  try {
    features = map.queryRenderedFeatures({ layers: candidateLayers }) || [];
  } catch {
    return [];
  }

  const seen = new Set();
  const hits = [];
  for (const f of features) {
    const p = f.properties || {};
    const name = p['name:vi'] || p.name || p['name:latin'] || '';
    if (!name) continue;
    const nNorm = normalizeVnText(name);
    if (!nNorm.includes(qNorm)) continue;

    const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
    if (!coords || coords.length < 2) continue;
    const [lng, lat] = coords;
    const key = `${nNorm}_${lng.toFixed(4)}_${lat.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    hits.push({
      name,
      subtitle: 'Hiển thị trên bản đồ · Đang lấy địa chỉ...',
      needsReverseAddr: true,
      lng,
      lat,
      distanceMeters: distanceMeters([bias.lng, bias.lat], [lng, lat])
    });
  }
  return hits.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 5);
}

let searchDebounce = null;
el.searchInput.addEventListener('input', () => {
  clearActivePoiChip();
  const q = el.searchInput.value;
  el.clearSearchBtn.classList.toggle('hidden', !q.trim());
  clearTimeout(searchDebounce);

  const savedMatches = filterSavedPlaces(q);
  if (q.trim().length < 2) {
    if (savedMatches.length && q.trim().length > 0) {
      el.searchResults.innerHTML = '';
      for (const s of savedMatches) el.searchResults.appendChild(renderSearchResultRow(s, true));
      el.searchResults.classList.remove('hidden');
    } else {
      el.searchResults.classList.add('hidden');
    }
    return;
  }

  searchDebounce = setTimeout(async () => {
    const bias = state.gpsCoords ? { lng: state.gpsCoords.lng, lat: state.gpsCoords.lat } : map.getCenter();
    const mapHits = searchVisibleMapLabels(q, bias);
    const apiList = await searchPlaces(q, { lng: bias.lng, lat: bias.lat });
    if (el.searchInput.value.trim() !== q.trim()) return;

    // Merge visible map labels + API results without duplicates
    const list = [...apiList];
    for (const m of mapHits) {
      const exists = list.some(
        (x) =>
          normalizeVnText(x.name) === normalizeVnText(m.name) &&
          distanceMeters([x.lng, x.lat], [m.lng, m.lat]) < 150
      );
      if (!exists) list.unshift(m);
    }
    el.searchResults.innerHTML = '';
    const savedNow = filterSavedPlaces(q);
    for (const s of savedNow) {
      el.searchResults.appendChild(renderSearchResultRow(s, true));
    }
    if (!list.length && !savedNow.length) {
      el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Không tìm thấy địa điểm phù hợp.</div>`;
    } else {
      const pendingNodes = [];
      for (const item of list) {
        const row = renderSearchResultRow(item, false);
        el.searchResults.appendChild(row);
        if (item.needsReverseAddr) {
          pendingNodes.push({ item, subEl: row.querySelector('.search-result-sub') });
        }
      }
      (async () => {
        for (const p of pendingNodes.slice(0, 3)) {
          if (el.searchInput.value.trim() !== q.trim()) break;
          const geo = await reverseGeocode(p.item.lng, p.item.lat);
          if (el.searchInput.value.trim() !== q.trim()) break;
          if (geo && geo.subtitle && p.subEl) {
            p.item.subtitle = geo.subtitle;
            p.item.needsReverseAddr = false;
            p.subEl.textContent = geo.subtitle;
          }
        }
      })();
    }
    el.searchResults.classList.remove('hidden');
  }, 320);
});

el.clearSearchBtn.addEventListener('click', () => {
  clearActivePoiChip();
  el.searchInput.value = '';
  el.clearSearchBtn.classList.add('hidden');
  el.searchResults.classList.add('hidden');
});

// ---------- Vehicle & Controls Event Wiring ----------
async function setVehicle(vehId) {
  if (state.vehicleId === vehId) return;
  state.vehicleId = vehId;
  vehicleLayer.setVehicleType(vehId);
  el.vehMotorbikeBtn.classList.toggle('active', vehId === 'motorbike');
  el.vehCarBtn.classList.toggle('active', vehId === 'car');
  showToast(`Đã chuyển sang ${VEHICLES[vehId].label} 3D`);

  if (state.mode === 'preview' && state.origin && state.destination) {
    await planRoute(state.origin, state.destination);
  } else if (state.mode === 'nav' && state.destination) {
    // Re-route live if switching between scooter and car mid-navigation? Keep seamless smooth swap!
    const veh = VEHICLES[vehId];
    el.navSwapVehicleBtn.textContent = vehId === 'motorbike' ? 'Sang Ô tô' : 'Sang Xe máy';
    voiceGuide.speak(`Đã chuyển sang ${veh.label}`, { interrupt: true });
  }
}

el.vehMotorbikeBtn.addEventListener('click', () => setVehicle('motorbike'));
el.vehCarBtn.addEventListener('click', () => setVehicle('car'));
el.navSwapVehicleBtn.addEventListener('click', () => {
  setVehicle(state.vehicleId === 'motorbike' ? 'car' : 'motorbike');
});

document.querySelectorAll('[data-city]').forEach((btn) => {
  btn.addEventListener('click', () => switchCity(btn.dataset.city));
});

el.voiceBtn.addEventListener('click', () => {
  voiceGuide.unlockAudio();
  voiceGuide.enabled = !voiceGuide.enabled;
  el.voiceBtn.classList.toggle('voice-off', !voiceGuide.enabled);
  showToast(voiceGuide.enabled ? 'Đã bật giọng nói chỉ đường tiếng Việt' : 'Đã tắt giọng nói chỉ đường');
  if (voiceGuide.enabled) {
    voiceGuide.speak('Đã bật chỉ đường bằng giọng nói', { chime: true });
  }
});

el.gpsBtn.addEventListener('click', async () => {
  if (isExpoWebView()) {
    showToast('Đang lấy GPS từ iPhone...');
    const coords = await requestExpoGpsOnce(7000);
    if (coords) {
      state.origin = { name: 'Vị trí của tôi', lng: coords.lng, lat: coords.lat };
      vehicleLayer.updatePose({ lng: coords.lng, lat: coords.lat });
      updateGpsAccuracy(coords.lng, coords.lat, coords.accuracy);
      map.flyTo({ center: [coords.lng, coords.lat], zoom: 17.5, pitch: state.is3D ? 58 : 0, duration: 900 });
      const accText = Number.isFinite(coords.accuracy) ? ` (±${Math.round(coords.accuracy)} m)` : '';
      showToast(`Đã định vị vị trí của bạn${accText}!`);
      postToExpo({ type: 'HAPTIC', style: 'light' });
    } else {
      showToast('Hãy cấp quyền Vị trí cho Expo Go trong Cài đặt iPhone.', 3400);
    }
    return;
  }

  if (!navigator.geolocation) {
    showToast('Thiết bị không hỗ trợ GPS.');
    return;
  }
  showToast('Đang tìm vị trí GPS...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { longitude: lng, latitude: lat, accuracy } = pos.coords;
      state.origin = { name: 'Vị trí của tôi', lng, lat };
      vehicleLayer.updatePose({ lng, lat });
      updateGpsAccuracy(lng, lat, accuracy);
      map.flyTo({ center: [lng, lat], zoom: 17.5, pitch: state.is3D ? 58 : 0, duration: 900 });
      const accText = Number.isFinite(accuracy) ? ` (±${Math.round(accuracy)} m)` : '';
      showToast(`Đã định vị vị trí của bạn${accText}!`);
    },
    () => {
      showToast('Hãy cấp quyền vị trí (và mở qua HTTPS) để dùng GPS thật.', 3400);
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
});

el.recenterBtn.addEventListener('click', () => {
  state.followCamera = true;
  el.recenterBtn.classList.add('hidden');
  const veh = VEHICLES[state.vehicleId];
  map.easeTo({
    center: [vehicleLayer.lng, vehicleLayer.lat],
    zoom: veh.navZoom,
    pitch: state.is3D ? veh.navPitch : 0,
    bearing: state.smoothBearing,
    padding: { top: 205, bottom: 135, left: 0, right: 0 },
    duration: 550
  });
});

el.closePreviewBtn.addEventListener('click', () => {
  state.destination = null;
  state.routes = [];
  updateMarkers();
  refreshRouteLayers();
  setUIMode('explore');
  map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 });
});

el.startGpsBtn.addEventListener('click', startGpsNavigation);
el.exitNavBtn.addEventListener('click', () => stopNavigation(true));

if (el.clearPoiPinsBtn) {
  el.clearPoiPinsBtn.addEventListener('click', () => {
    clearActivePoiChip();
    clearNearbyPoisOnMap();
    showToast('Đã ẩn các ghim tiện ích trên bản đồ.');
  });
}

if (el.saveDestBtn) {
  el.saveDestBtn.addEventListener('click', () => {
    if (!state.destination) return;
    openSavePlaceModal(state.destination);
  });
}

if (el.saveCurrentCenterBtn) {
  el.saveCurrentCenterBtn.addEventListener('click', async () => {
    const targetCoord = state.gpsCoords
      ? { lng: state.gpsCoords.lng, lat: state.gpsCoords.lat }
      : map.getCenter();
    showToast('Đang lấy tên địa điểm...');
    const place = await reverseGeocode(targetCoord.lng, targetCoord.lat);
    openSavePlaceModal(place);
  });
}

// ---------- Settings Modal Wiring ----------
async function applyMapMode(modeIdx) {
  state.mapModeIdx = ((modeIdx % MAP_MODES.length) + MAP_MODES.length) % MAP_MODES.length;
  const m = MAP_MODES[state.mapModeIdx];
  document.body.classList.toggle('theme-night', m.id === 'night3d');
  vehicleLayer.setNightMode(m.id === 'night3d');
  showToast(`Giao diện: ${m.label}`);
  syncSettingsUI();
  const style = await buildMapStyle(m.id, { navActive: state.mode === 'nav' });
  map.setStyle(style, { diff: false });
}

function toggle3DView() {
  state.is3D = !state.is3D;
  el.tiltBtn.classList.toggle('active', state.is3D);
  el.tiltBtn.textContent = state.is3D ? '3D' : '2D';
  map.easeTo({ pitch: state.is3D ? 58 : 0, duration: 500 });
  syncSettingsUI();
}

function syncSettingsUI() {
  document.querySelectorAll('[data-map-mode]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.mapMode) === state.mapModeIdx);
  });
  document.querySelectorAll('[data-radius]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.radius) === state.poiRadiusMeters);
  });
  if (el.settingVoiceToggleBtn) {
    el.settingVoiceToggleBtn.textContent = voiceGuide.enabled ? 'Đang bật' : 'Đang tắt';
    el.settingVoiceToggleBtn.classList.toggle('active', voiceGuide.enabled);
  }
  if (el.setting3DToggleBtn) {
    el.setting3DToggleBtn.textContent = state.is3D ? 'Đang bật' : 'Đang tắt';
    el.setting3DToggleBtn.classList.toggle('active', state.is3D);
  }
  if (el.settingSavedCount) {
    el.settingSavedCount.textContent = String(state.savedPlaces.length);
  }
}

el.layerBtn.addEventListener('click', () => applyMapMode(state.mapModeIdx + 1));
el.tiltBtn.addEventListener('click', toggle3DView);

if (el.settingsBtn) {
  el.settingsBtn.addEventListener('click', () => {
    syncSettingsUI();
    el.settingsModal.classList.remove('hidden');
  });
}
if (el.closeSettingsBtn) {
  el.closeSettingsBtn.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
}
if (el.settingsModal) {
  el.settingsModal.addEventListener('click', (e) => {
    if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
  });
}
document.querySelectorAll('[data-map-mode]').forEach((b) => {
  b.addEventListener('click', () => applyMapMode(Number(b.dataset.mapMode) || 0));
});
document.querySelectorAll('[data-radius]').forEach((b) => {
  b.addEventListener('click', () => {
    const r = Number(b.dataset.radius) || 5000;
    state.poiRadiusMeters = r;
    try {
      localStorage.setItem(POI_RADIUS_KEY, String(r));
    } catch {
      // Ignore
    }
    syncSettingsUI();
    showToast(`Bán kính tìm tiện ích: ${r / 1000} km`);
  });
});
if (el.settingVoiceToggleBtn) {
  el.settingVoiceToggleBtn.addEventListener('click', () => {
    el.voiceBtn.click();
    syncSettingsUI();
  });
}
if (el.settingTestVoiceBtn) {
  el.settingTestVoiceBtn.addEventListener('click', () => {
    voiceGuide.unlockAudio();
    voiceGuide.speak('Trong 200 mét, rẽ phải vào đường Lê Lợi. Chúc bạn lái xe an toàn!', { chime: true, interrupt: true });
  });
}
if (el.setting3DToggleBtn) {
  el.setting3DToggleBtn.addEventListener('click', toggle3DView);
}
if (el.clearSavedPlacesBtn) {
  el.clearSavedPlacesBtn.addEventListener('click', () => {
    state.savedPlaces = [];
    persistSavedPlaces();
    renderSavedPlaces();
    refreshSavedPlacesLayer();
    syncSettingsUI();
    showToast('Đã xóa toàn bộ địa chỉ đã lưu.');
  });
}

// ---------- Save Place Modal Wiring ----------
document.querySelectorAll('[data-save-tag]').forEach((btn) => {
  btn.addEventListener('click', () => {
    el.savePlaceNameInput.value = btn.dataset.saveTag;
  });
});
if (el.closeSavePlaceBtn) {
  el.closeSavePlaceBtn.addEventListener('click', () => el.savePlaceModal.classList.add('hidden'));
}
if (el.savePlaceModal) {
  el.savePlaceModal.addEventListener('click', (e) => {
    if (e.target === el.savePlaceModal) el.savePlaceModal.classList.add('hidden');
  });
}
if (el.confirmSavePlaceBtn) {
  el.confirmSavePlaceBtn.addEventListener('click', () => {
    const target = state.pendingSaveTarget;
    if (!target) return;
    const name = el.savePlaceNameInput.value.trim() || target.name || 'Địa điểm đã lưu';
    const entry = {
      id: `sp_${Date.now()}`,
      name,
      subtitle: target.subtitle || `${target.lat.toFixed(5)}, ${target.lng.toFixed(5)}`,
      lng: target.lng,
      lat: target.lat,
      createdAt: Date.now()
    };
    state.savedPlaces.unshift(entry);
    persistSavedPlaces();
    renderSavedPlaces();
    refreshSavedPlacesLayer();
    el.savePlaceModal.classList.add('hidden');
    state.pendingSaveTarget = null;
    showToast(`Đã lưu "${name}" lên bản đồ!`);
  });
}

el.stepsToggleBtn.addEventListener('click', openStepsModal);
el.navMainCard.addEventListener('click', openStepsModal);
el.closeStepsBtn.addEventListener('click', () => el.stepsModal.classList.add('hidden'));
el.stepsModal.addEventListener('click', (e) => {
  if (e.target === el.stepsModal) el.stepsModal.classList.add('hidden');
});

el.installIosBtn.addEventListener('click', () => {
  if (el.settingsModal) el.settingsModal.classList.add('hidden');
  el.iosModal.classList.remove('hidden');
});
el.closeIosBtn.addEventListener('click', () => el.iosModal.classList.add('hidden'));
el.iosModal.addEventListener('click', (e) => {
  if (e.target === el.iosModal) el.iosModal.classList.add('hidden');
});
el.testVoiceBtn.addEventListener('click', () => {
  voiceGuide.unlockAudio();
  voiceGuide.speak('Trong 200 mét, rẽ phải vào đường Lê Lợi. Chúc bạn lái xe an toàn!', { chime: true, interrupt: true });
});

// ---------- Satellite Preview Events ----------
if (el.satStreetViewBtn) {
  el.satStreetViewBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openStreetViewAt(state.destination);
  });
}
if (el.satModalStreetViewBtn) {
  el.satModalStreetViewBtn.addEventListener('click', () => {
    openStreetViewAt(state.destination);
  });
}
if (el.satZoomToggleBtn) {
  el.satZoomToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    satCardZoom = satCardZoom >= 18 ? 16 : 18;
    updateDestSatellitePreview(state.destination);
  });
}
if (el.satExpandBtn) {
  el.satExpandBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openSatelliteModal(state.destination, satCardZoom);
  });
}
if (el.destSatCard) {
  el.destSatCard.addEventListener('click', () => {
    openSatelliteModal(state.destination, satCardZoom);
  });
}
if (el.closeSatModalBtn) {
  el.closeSatModalBtn.addEventListener('click', () => el.satModal.classList.add('hidden'));
}
if (el.satModal) {
  el.satModal.addEventListener('click', (e) => {
    if (e.target === el.satModal) el.satModal.classList.add('hidden');
  });
}
document.querySelectorAll('[data-sat-zoom]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!state.destination) return;
    openSatelliteModal(state.destination, Number(btn.dataset.satZoom) || 17);
  });
});
if (el.satSwitchMapBtn) {
  el.satSwitchMapBtn.addEventListener('click', async () => {
    if (!state.destination) return;
    el.satModal.classList.add('hidden');
    const satIdx = MAP_MODES.findIndex((m) => m.id === 'satellite3d');
    if (satIdx !== -1 && state.mapModeIdx !== satIdx) {
      await applyMapMode(satIdx);
    }
    map.flyTo({
      center: [state.destination.lng, state.destination.lat],
      zoom: Math.max(17.5, satModalZoom),
      pitch: state.is3D ? 50 : 0,
      duration: 900
    });
    showToast('Đã chuyển sang bản đồ vệ tinh tại điểm đến!');
  });
}

// Register Service Worker for iPhone PWA installability
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Launch!
initMap();
