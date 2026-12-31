import { CITIES, VEHICLES, MAP_MODES } from './config.js';
import { buildMapStyle, addRouteLayers } from './mapStyles.js';
import { Vehicle3DLayer } from './vehicles3d.js';
import {
  fetchRoutes,
  sampleRouteAtDistance,
  splitRouteAtDistance,
  projectPointOntoRoute,
  normalizeAngleDiff,
  formatDistance,
  formatDuration,
  formatArrivalClock
} from './routing.js';
import { searchPlaces, reverseGeocode, POI_CATEGORIES, searchNearbyPois } from './geocoding.js';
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

// ---------- App State ----------
const state = {
  cityId: 'hcm',
  vehicleId: 'motorbike',
  mapModeIdx: 0,
  is3D: true,
  mode: 'explore', // 'explore' | 'preview' | 'nav'
  navSource: 'sim', // 'sim' | 'gps'
  origin: null,
  destination: null,
  routes: [],
  selectedRouteIdx: 0,
  // Simulation & GPS state
  simRunning: false,
  simPaused: false,
  simSpeedMult: 1,
  simDistance: 0,
  simRafId: null,
  lastFrameTime: 0,
  lastBearing: 0,
  smoothBearing: 0,
  currentSpeedKmh: 0,
  lastRouteSplitAt: -999,
  followCamera: true,
  activeStepIdx: 0,
  spokenStages: new Set(),
  gpsWatchId: null,
  gpsCoords: null,
  activePoiKey: null,
  lastRerouteAt: 0,
  wakeLock: null
};

// ---------- DOM References ----------
const el = {
  topExploreUI: document.getElementById('topExploreUI'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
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
  simBadge: document.getElementById('simBadge'),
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
  quickRoutesList: document.getElementById('quickRoutesList'),
  previewSheet: document.getElementById('previewSheet'),
  previewDestName: document.getElementById('previewDestName'),
  previewOriginLine: document.getElementById('previewOriginLine'),
  routeAltsRow: document.getElementById('routeAltsRow'),
  closePreviewBtn: document.getElementById('closePreviewBtn'),
  startGpsBtn: document.getElementById('startGpsBtn'),
  startSimBtn: document.getElementById('startSimBtn'),
  navSheet: document.getElementById('navSheet'),
  navEta: document.getElementById('navEta'),
  navMeta: document.getElementById('navMeta'),
  stepsToggleBtn: document.getElementById('stepsToggleBtn'),
  exitNavBtn: document.getElementById('exitNavBtn'),
  simControlsStrip: document.getElementById('simControlsStrip'),
  simPauseBtn: document.getElementById('simPauseBtn'),
  navSwapVehicleBtn: document.getElementById('navSwapVehicleBtn'),
  stepsModal: document.getElementById('stepsModal'),
  stepsListBody: document.getElementById('stepsListBody'),
  closeStepsBtn: document.getElementById('closeStepsBtn'),
  iosModal: document.getElementById('iosModal'),
  closeIosBtn: document.getElementById('closeIosBtn'),
  testVoiceBtn: document.getElementById('testVoiceBtn'),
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
  el.simControlsStrip.classList.toggle('hidden', !(mode === 'nav' && state.navSource === 'sim'));
  el.simBadge.classList.toggle('hidden', !(mode === 'nav' && state.navSource === 'sim'));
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
    // Allow clicking an alternate route line to switch quickly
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

  // Ensure route ribbons, chevrons, markers, and 3D vehicle survive style switches cleanly
  map.on('style.load', () => {
    addRouteLayers(map);
    if (!map.getLayer(vehicleLayer.id)) {
      map.addLayer(vehicleLayer);
    }
    refreshRouteLayers(state.mode === 'nav' ? state.simDistance : null);
    if (state.gpsCoords) {
      updateGpsAccuracy(state.gpsCoords.lng, state.gpsCoords.lat, state.gpsCoords.accuracy);
    }
  });

  renderQuickRoutes();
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

// ---------- Quick Routes & City Switching ----------
function renderQuickRoutes() {
  const city = CITIES[state.cityId];
  el.quickRoutesList.innerHTML = '';
  for (const qr of city.quickRoutes) {
    const btn = document.createElement('button');
    btn.className = 'quick-route-btn';
    btn.innerHTML = `
      <div class="qr-left">
        <div class="qr-icon">${maneuverSvg('right', 18)}</div>
        <div style="min-width:0;">
          <div class="qr-title">${qr.label}</div>
          <div class="qr-sub">Từ ${qr.from.name}</div>
        </div>
      </div>
      <span class="qr-tag">${qr.tag}</span>
    `;
    btn.addEventListener('click', () => {
      voiceGuide.unlockAudio();
      planRoute(qr.from, qr.to);
    });
    el.quickRoutesList.appendChild(btn);
  }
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
  renderQuickRoutes();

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

// ---------- Routing & Preview ----------
async function planRoute(origin, destination) {
  stopNavigation(false);
  state.origin = origin;
  state.destination = destination;
  state.routes = [];
  state.selectedRouteIdx = 0;

  setUIMode('preview');
  el.previewDestName.textContent = destination.name || 'Điểm đến';
  el.previewOriginLine.textContent = `Từ ${origin.name || 'điểm xuất phát'} · Đang tìm đường thật (${VEHICLES[state.vehicleId].label})...`;
  el.routeAltsRow.innerHTML = '';
  updateMarkers();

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

// ---------- Simulation Engine ("Chạy thử 3D") ----------
function startSimulation() {
  const route = activeRoute();
  if (!route) return;
  voiceGuide.unlockAudio();
  stopNavigation(false);
  clearGpsAccuracy();

  state.navSource = 'sim';
  state.simRunning = true;
  state.simPaused = false;
  state.simDistance = 0;
  state.activeStepIdx = Math.min(1, route.steps.length - 1);
  state.spokenStages.clear();
  state.followCamera = true;
  state.lastRouteSplitAt = -999;
  el.simPauseBtn.textContent = 'Tạm dừng';
  el.simPauseBtn.classList.add('active');

  setUIMode('nav');
  applyNavBuildingClarity(true);
  refreshRouteLayers(0);

  const veh = VEHICLES[state.vehicleId];
  const s0 = sampleRouteAtDistance(route, 0);
  state.smoothBearing = s0.bearing;
  state.lastBearing = s0.bearing;
  vehicleLayer.updatePose({
    lng: s0.lng,
    lat: s0.lat,
    bearing: s0.bearing,
    speedKmh: 0,
    leanAngle: 0,
    braking: false
  });

  // Immediately position chase camera behind the 3D vehicle
  map.easeTo({
    center: [s0.lng, s0.lat],
    zoom: veh.navZoom,
    pitch: state.is3D ? veh.navPitch : 0,
    bearing: s0.bearing,
    padding: { top: 205, bottom: 135, left: 0, right: 0 },
    duration: 750
  });

  const firstMsg = route.steps[1]?.text || route.steps[0]?.text || 'Đi thẳng theo tuyến đường';
  voiceGuide.speak(
    `Bắt đầu mô phỏng bằng ${veh.label.toLowerCase()} đến ${state.destination?.name || 'điểm đến'}. ${firstMsg}`,
    { chime: true }
  );

  updateGuidanceUI(route, 0, 0);
  state.lastFrameTime = performance.now();
  state.simRafId = requestAnimationFrame(simTick);
}

function simTick(now) {
  if (!state.simRunning) return;
  const dt = Math.min(0.08, (now - state.lastFrameTime) / 1000);
  state.lastFrameTime = now;

  const route = activeRoute();
  if (!route) return;

  if (!state.simPaused) {
    const veh = VEHICLES[state.vehicleId];
    // Look ahead to detect upcoming sharp turns -> realistic braking & cornering lean!
    const here = sampleRouteAtDistance(route, state.simDistance);
    const ahead = sampleRouteAtDistance(route, state.simDistance + 26);
    const turnAhead = Math.abs(normalizeAngleDiff(ahead.bearing, here.bearing));

    let targetKmh = veh.cruiseKmh;
    if (turnAhead > 32) targetKmh = veh.turnKmh;
    else if (turnAhead > 16) targetKmh = veh.cruiseKmh * 0.68;
    else if (here.remaining < 45) targetKmh = Math.max(10, here.remaining * 0.45);

    const braking = targetKmh < state.currentSpeedKmh - 2.5;
    const accelRate = braking ? 28 : 16;
    const deltaV = targetKmh - state.currentSpeedKmh;
    state.currentSpeedKmh += Math.sign(deltaV) * Math.min(Math.abs(deltaV), accelRate * dt * state.simSpeedMult);

    const stepMeters = (state.currentSpeedKmh / 3.6) * dt * state.simSpeedMult;
    state.simDistance += stepMeters;

    if (state.simDistance >= route.distance) {
      state.simDistance = route.distance;
      const fin = sampleRouteAtDistance(route, route.distance);
      vehicleLayer.updatePose({
        lng: fin.lng,
        lat: fin.lat,
        bearing: state.smoothBearing,
        speedKmh: 0,
        leanAngle: 0,
        braking: true
      });
      refreshRouteLayers(route.distance);
      el.maneuverIconBox.innerHTML = maneuverSvg('arrive', 32);
      el.maneuverDist.textContent = '0 m';
      el.maneuverText.textContent = `Đã đến ${state.destination?.name || 'nơi'}`;
      el.navThenPill.classList.add('hidden');
      el.navEta.textContent = 'Đã đến nơi';
      el.speedVal.textContent = '0';
      voiceGuide.speak(`Bạn đã đến nơi: ${state.destination?.name || ''}`, { chime: true, chimeType: 'arrive', interrupt: true });
      showToast('🎉 Đã hoàn thành hành trình mô phỏng!', 4000);
      state.simRunning = false;
      return;
    }

    const pos = sampleRouteAtDistance(route, state.simDistance);
    const bearingDiff = normalizeAngleDiff(pos.bearing, state.smoothBearing);
    state.smoothBearing = (state.smoothBearing + bearingDiff * Math.min(1, dt * 6.5) + 360) % 360;

    // Physical lean angle proportional to turning rate
    const turnRate = normalizeAngleDiff(pos.bearing, state.lastBearing) / Math.max(0.016, dt);
    state.lastBearing = pos.bearing;
    const leanTarget = Math.max(-0.34, Math.min(0.34, (turnRate * Math.PI) / 180 * 0.42));

    vehicleLayer.updatePose({
      lng: pos.lng,
      lat: pos.lat,
      bearing: state.smoothBearing,
      speedKmh: state.currentSpeedKmh,
      leanAngle: leanTarget,
      braking
    });

    // Update road progress ribbon smoothly without heavy GeoJSON churn
    if (Math.abs(state.simDistance - state.lastRouteSplitAt) > 2.5) {
      state.lastRouteSplitAt = state.simDistance;
      refreshRouteLayers(state.simDistance);
    }

    updateGuidanceUI(route, state.simDistance, state.currentSpeedKmh);

    if (state.followCamera) {
      map.jumpTo({
        center: [pos.lng, pos.lat],
        zoom: veh.navZoom,
        pitch: state.is3D ? veh.navPitch : 0,
        bearing: state.smoothBearing,
        padding: { top: 205, bottom: 135, left: 0, right: 0 }
      });
    }
  }

  state.simRafId = requestAnimationFrame(simTick);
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

function startGpsNavigation() {
  const route = activeRoute();
  if (!route) return;
  if (!navigator.geolocation) {
    showToast('Thiết bị không hỗ trợ GPS — đang chuyển sang Chạy thử 3D.');
    startSimulation();
    return;
  }

  voiceGuide.unlockAudio();
  stopNavigation(false);
  clearGpsAccuracy();
  requestWakeLock();

  state.navSource = 'gps';
  state.followCamera = true;
  state.activeStepIdx = Math.min(1, route.steps.length - 1);
  state.spokenStages.clear();
  setUIMode('nav');
  applyNavBuildingClarity(true);
  refreshRouteLayers(0);

  showToast('Đang theo dõi vị trí GPS thực tế...');
  voiceGuide.speak(`Bắt đầu chỉ đường đến ${state.destination?.name || 'điểm đến'}`, { chime: true });

  state.gpsWatchId = navigator.geolocation.watchPosition(
    async (pos) => {
      const { longitude: lng, latitude: lat, heading, speed, accuracy } = pos.coords;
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
      const targetBearing = Number.isFinite(heading) && speedKmh > 3 ? heading : sampled.bearing;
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
    },
    (err) => {
      showToast('Không lấy được GPS (cần HTTPS). Bạn có thể bấm "Chạy thử 3D"!', 3600);
      console.warn('GPS error:', err);
    },
    { enableHighAccuracy: true, maximumAge: 1500, timeout: 10000 }
  );
}

function stopNavigation(returnToPreview = true) {
  state.simRunning = false;
  if (state.simRafId) {
    cancelAnimationFrame(state.simRafId);
    state.simRafId = null;
  }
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

function getGpsOriginForPoi() {
  return new Promise((resolve) => {
    const freshGps = state.gpsCoords && Date.now() - state.gpsCoords.updatedAt < 45000;
    if (freshGps) {
      resolve({
        name: 'Vị trí của tôi',
        lng: state.gpsCoords.lng,
        lat: state.gpsCoords.lat,
        isRealGps: true
      });
      return;
    }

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

    const catLabel = POI_CATEGORIES[poiKey].label;
    el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Đang định vị GPS & tìm ${catLabel.toLowerCase()} gần nhất...</div>`;
    el.searchResults.classList.remove('hidden');

    const origin = await getGpsOriginForPoi();
    if (state.activePoiKey !== poiKey) return;

    if (!origin.isRealGps) {
      showToast(`Chưa có GPS thật — đang tìm ${catLabel.toLowerCase()} quanh tâm bản đồ.`);
    }

    const list = await searchNearbyPois(poiKey, origin);
    if (state.activePoiKey !== poiKey) return;

    el.searchResults.innerHTML = '';
    if (!list.length) {
      el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Không tìm thấy ${catLabel.toLowerCase()} nào trong bán kính 3,5 km.</div>`;
      return;
    }

    for (const item of list) {
      const row = document.createElement('button');
      row.className = 'search-result-item';
      row.innerHTML = `
        <div class="pin-badge">${maneuverSvg('arrive', 16)}</div>
        <div style="min-width:0; flex:1;">
          <div class="search-result-title">${item.name}</div>
          <div class="search-result-sub">${item.subtitle}</div>
        </div>
        <div class="search-result-dist">${formatDistance(item.distanceMeters)}</div>
      `;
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
    }
  });
}

// ---------- Search Autocomplete ----------
let searchDebounce = null;
el.searchInput.addEventListener('input', () => {
  clearActivePoiChip();
  const q = el.searchInput.value;
  el.clearSearchBtn.classList.toggle('hidden', !q.trim());
  clearTimeout(searchDebounce);
  if (q.trim().length < 2) {
    el.searchResults.classList.add('hidden');
    return;
  }
  searchDebounce = setTimeout(async () => {
    const center = map.getCenter();
    const list = await searchPlaces(q, { lng: center.lng, lat: center.lat });
    el.searchResults.innerHTML = '';
    if (!list.length) {
      el.searchResults.innerHTML = `<div style="padding:12px 14px; font-size:13.5px; color:var(--text-subtle);">Không tìm thấy địa điểm phù hợp.</div>`;
    } else {
      for (const item of list) {
        const btn = document.createElement('button');
        btn.className = 'search-result-item';
        btn.innerHTML = `
          <div class="pin-badge">${maneuverSvg('arrive', 16)}</div>
          <div style="min-width:0;">
            <div class="search-result-title">${item.name}</div>
            <div class="search-result-sub">${item.subtitle}</div>
          </div>
        `;
        btn.addEventListener('click', () => {
          voiceGuide.unlockAudio();
          el.searchResults.classList.add('hidden');
          el.searchInput.value = item.name;
          el.searchInput.blur();
          const origin = state.origin || {
            name: `Vị trí hiện tại (${CITIES[state.cityId].name})`,
            lng: vehicleLayer.lng,
            lat: vehicleLayer.lat
          };
          planRoute(origin, item);
        });
        el.searchResults.appendChild(btn);
      }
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

el.layerBtn.addEventListener('click', async () => {
  state.mapModeIdx = (state.mapModeIdx + 1) % MAP_MODES.length;
  const m = MAP_MODES[state.mapModeIdx];
  document.body.classList.toggle('theme-night', m.id === 'night3d');
  vehicleLayer.setNightMode(m.id === 'night3d');
  showToast(`Giao diện: ${m.label}`);
  const style = await buildMapStyle(m.id, { navActive: state.mode === 'nav' });
  map.setStyle(style, { diff: false });
});

el.tiltBtn.addEventListener('click', () => {
  state.is3D = !state.is3D;
  el.tiltBtn.classList.toggle('active', state.is3D);
  el.tiltBtn.textContent = state.is3D ? '3D' : '2D';
  map.easeTo({ pitch: state.is3D ? 58 : 0, duration: 500 });
});

el.gpsBtn.addEventListener('click', () => {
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

el.startSimBtn.addEventListener('click', startSimulation);
el.startGpsBtn.addEventListener('click', startGpsNavigation);
el.exitNavBtn.addEventListener('click', () => stopNavigation(true));

el.simPauseBtn.addEventListener('click', () => {
  state.simPaused = !state.simPaused;
  el.simPauseBtn.textContent = state.simPaused ? 'Tiếp tục' : 'Tạm dừng';
  el.simPauseBtn.classList.toggle('active', !state.simPaused);
});

document.querySelectorAll('[data-sim-speed]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.simSpeedMult = parseFloat(btn.dataset.simSpeed) || 1;
    document.querySelectorAll('[data-sim-speed]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
  });
});

el.stepsToggleBtn.addEventListener('click', openStepsModal);
el.navMainCard.addEventListener('click', openStepsModal);
el.closeStepsBtn.addEventListener('click', () => el.stepsModal.classList.add('hidden'));
el.stepsModal.addEventListener('click', (e) => {
  if (e.target === el.stepsModal) el.stepsModal.classList.add('hidden');
});

el.installIosBtn.addEventListener('click', () => el.iosModal.classList.remove('hidden'));
el.closeIosBtn.addEventListener('click', () => el.iosModal.classList.add('hidden'));
el.iosModal.addEventListener('click', (e) => {
  if (e.target === el.iosModal) el.iosModal.classList.add('hidden');
});
el.testVoiceBtn.addEventListener('click', () => {
  voiceGuide.unlockAudio();
  voiceGuide.speak('Trong 200 mét, rẽ phải vào đường Lê Lợi. Chúc bạn lái xe an toàn!', { chime: true, interrupt: true });
});

// Register Service Worker for iPhone PWA installability
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Launch!
initMap();
