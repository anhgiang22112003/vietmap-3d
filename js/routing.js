// Real-road routing (Valhalla motor_scooter/auto with vi-VN voice instructions + OSRM fallback)
import { VALHALLA_URL, OSRM_URL, VEHICLES } from './config.js';

// Decode Valhalla precision-6 (or OSRM precision-5) encoded polyline into [[lng, lat], ...]
export function decodePolyline(str, precision = 6) {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coordinates = [];
  const factor = Math.pow(10, precision);

  while (index < str.length) {
    let shift = 0;
    let result = 0;
    let byte;
    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    shift = 0;
    result = 0;
    do {
      byte = str.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    coordinates.push([lng / factor, lat / factor]);
  }
  return coordinates;
}

// Haversine distance in meters
export function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Compass bearing (0 = North, 90 = East, clockwise degrees)
export function bearingDegrees(a, b) {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const dLng = (b[0] - a[0]) * toRad;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * toDeg + 360) % 360;
}

export function normalizeAngleDiff(targetDeg, currentDeg) {
  let diff = ((targetDeg - currentDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

// Map Valhalla maneuver numeric type to semantic icon key
function mapValhallaManeuver(type) {
  switch (type) {
    case 1:
    case 2:
    case 3:
      return 'depart';
    case 4:
    case 5:
    case 6:
      return 'arrive';
    case 7:
    case 8:
    case 17:
    case 18:
    case 19:
    case 20:
    case 21:
    case 22:
      return 'straight';
    case 9:
    case 23:
      return 'slight-right';
    case 10:
    case 24:
      return 'right';
    case 11:
      return 'sharp-right';
    case 12:
    case 13:
      return 'uturn';
    case 14:
      return 'sharp-left';
    case 15:
    case 25:
      return 'left';
    case 16:
      return 'slight-left';
    case 26:
    case 27:
    case 28:
      return 'roundabout';
    default:
      return 'straight';
  }
}

// Map OSRM maneuver type/modifier to semantic icon + Vietnamese instruction
function translateOsrmManeuver(step) {
  const m = step.maneuver || {};
  const street = step.name ? ` vào ${step.name}` : '';
  const type = m.type || 'continue';
  const mod = m.modifier || '';

  if (type === 'depart') return { icon: 'depart', text: step.name ? `Bắt đầu trên ${step.name}` : 'Bắt đầu hành trình' };
  if (type === 'arrive') return { icon: 'arrive', text: 'Bạn đã đến nơi' };
  if (type === 'roundabout' || type === 'rotary') {
    const exit = m.exit ? `lối ra thứ ${m.exit}` : 'lối ra';
    return { icon: 'roundabout', text: `Vào vòng xuyến, đi theo ${exit}${street}` };
  }
  if (mod === 'uturn') return { icon: 'uturn', text: `Quay đầu${street}` };
  if (mod === 'sharp left') return { icon: 'sharp-left', text: `Rẽ gắt trái${street}` };
  if (mod === 'left') return { icon: 'left', text: `Rẽ trái${street}` };
  if (mod === 'slight left') return { icon: 'slight-left', text: `Chếch sang trái${street}` };
  if (mod === 'sharp right') return { icon: 'sharp-right', text: `Rẽ gắt phải${street}` };
  if (mod === 'right') return { icon: 'right', text: `Rẽ phải${street}` };
  if (mod === 'slight right') return { icon: 'slight-right', text: `Chếch sang phải${street}` };
  return { icon: 'straight', text: step.name ? `Đi thẳng trên ${step.name}` : 'Tiếp tục đi thẳng' };
}

function buildCumulativeDistances(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + distanceMeters(coords[i - 1], coords[i]));
  }
  return cum;
}

function buildRouteObject(coords, totalDistance, totalDuration, steps, source) {
  const cumDistances = buildCumulativeDistances(coords);
  const actualTotal = cumDistances[cumDistances.length - 1] || totalDistance;

  // Stamp exact coordinate distance along polyline for every maneuver step
  const enrichedSteps = steps.map((s) => {
    const idx = Math.max(0, Math.min(coords.length - 1, s.shapeIndex ?? 0));
    return {
      ...s,
      shapeIndex: idx,
      coord: coords[idx],
      atDistance: cumDistances[idx]
    };
  });

  return {
    coordinates: coords,
    cumDistances,
    distance: actualTotal || totalDistance,
    duration: totalDuration,
    steps: enrichedSteps,
    source
  };
}

// Remove duplicate slash-joined OSM street names like "Rẽ trái vào Lê Thánh Tôn/Đường Lê Thánh Tôn"
function cleanVnInstruction(str) {
  if (!str) return '';
  return str
    .replace(/\.$/, '')
    .replace(/([^/,.;]+?)\s*\/\s*([^/,.;]+)/g, (match, left, right) => {
      // Split off leading action phrase (e.g. "Rẽ phải vào ") if present
      const prefixMatch = left.match(/^(.*?\b(?:vào|trên|theo|ra|qua|tới|đến|sang)\s+)(.+)$/i);
      const prefix = prefixMatch ? prefixMatch[1] : '';
      const a = (prefixMatch ? prefixMatch[2] : left).trim();
      const b = right.trim();
      if (b.toLowerCase().includes(a.toLowerCase())) return `${prefix}${b}`;
      if (a.toLowerCase().includes(b.toLowerCase())) return `${prefix}${a}`;
      return `${prefix}${b.length >= a.length ? b : a}`;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseValhallaTrip(trip) {
  const leg = trip.legs[0];
  const coords = decodePolyline(leg.shape, 6);
  const maneuvers = leg.maneuvers || [];
  const steps = maneuvers.map((m) => {
    const icon = mapValhallaManeuver(m.type);
    const streetRaw = Array.isArray(m.street_names) ? m.street_names.find((n) => /đường|phố|cầu|đại lộ/i.test(n)) || m.street_names[0] || '' : '';
    const street = cleanVnInstruction(streetRaw);
    const cleanText = cleanVnInstruction(m.instruction || '');
    const voiceText = cleanVnInstruction(
      m.verbal_pre_transition_instruction || m.verbal_succinct_transition_instruction || cleanText
    );
    return {
      icon,
      type: m.type,
      text: cleanText || (street ? `Đi trên ${street}` : 'Đi thẳng'),
      voiceText: voiceText || cleanText,
      streetName: street,
      distance: (m.length || 0) * 1000,
      duration: m.time || 0,
      shapeIndex: m.begin_shape_index || 0
    };
  });
  return buildRouteObject(
    coords,
    (trip.summary?.length || 0) * 1000,
    trip.summary?.time || 0,
    steps,
    'Valhalla'
  );
}

export async function fetchRoutes(origin, destination, vehicleId = 'motorbike') {
  const vehicle = VEHICLES[vehicleId] || VEHICLES.motorbike;

  // Primary: Valhalla with true motor_scooter vs auto routing + native vi-VN voice instructions!
  try {
    const body = {
      locations: [
        { lat: origin.lat, lon: origin.lng },
        { lat: destination.lat, lon: destination.lng }
      ],
      costing: vehicle.valhallaCosting,
      alternates: 2,
      directions_options: {
        language: 'vi-VN',
        units: 'km'
      }
    };
    if (vehicleId === 'motorbike') {
      body.costing_options = {
        motor_scooter: { use_highways: 0, use_primary: 0.75, top_speed: 65 }
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(VALHALLA_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      if (data.trip && data.trip.legs?.length) {
        const routes = [parseValhallaTrip(data.trip)];
        if (Array.isArray(data.alternates)) {
          for (const alt of data.alternates) {
            if (alt.trip && alt.trip.legs?.length) {
              routes.push(parseValhallaTrip(alt.trip));
            }
          }
        }
        return routes;
      }
    }
  } catch {
    // Fallback seamlessly to OSRM
  }

  // Fallback: OSRM public routing server
  const coordStr = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const url = `${OSRM_URL}/${vehicle.osrmProfile}/${coordStr}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Không tìm được tuyến đường thực tế. Vui lòng thử lại.');
  }
  const data = await res.json();
  if (!data.routes || !data.routes.length) {
    throw new Error('Không tìm thấy đường đi giữa 2 điểm này.');
  }

  return data.routes.map((r) => {
    const coords = r.geometry.coordinates;
    const rawSteps = r.legs[0].steps || [];
    const steps = rawSteps.map((s) => {
      const t = translateOsrmManeuver(s);
      // Find nearest shape index to step maneuver coordinate
      const target = s.maneuver.location;
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < coords.length; i++) {
        const d = distanceMeters(coords[i], target);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      return {
        icon: t.icon,
        text: t.text,
        voiceText: t.text,
        streetName: s.name || '',
        distance: s.distance || 0,
        duration: s.duration || 0,
        shapeIndex: bestIdx
      };
    });
    return buildRouteObject(coords, r.distance, r.duration, steps, 'OSRM');
  });
}

// Interpolate exact position [lng, lat] and tangent bearing along route at given distance (meters)
export function sampleRouteAtDistance(route, distMeters) {
  const { coordinates, cumDistances } = route;
  const maxD = cumDistances[cumDistances.length - 1];
  const d = Math.max(0, Math.min(maxD, distMeters));

  // Binary search segment
  let lo = 0;
  let hi = cumDistances.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDistances[mid] <= d) lo = mid;
    else hi = mid;
  }

  const segStart = cumDistances[lo];
  const segEnd = cumDistances[hi];
  const t = segEnd > segStart ? (d - segStart) / (segEnd - segStart) : 0;
  const a = coordinates[lo];
  const b = coordinates[hi];
  const lng = a[0] + (b[0] - a[0]) * t;
  const lat = a[1] + (b[1] - a[1]) * t;

  // Compute slightly smoothed forward tangent for butter-smooth bearing
  let lookA = [lng, lat];
  let lookB = b;
  if (distanceMeters(lookA, lookB) < 3 && hi + 1 < coordinates.length) {
    lookB = coordinates[hi + 1];
  }
  const bearing = bearingDegrees(lookA, lookB);

  return { lng, lat, bearing, segIndex: lo, dist: d, remaining: Math.max(0, maxD - d) };
}

// Split route polyline into completed & remaining LineStrings at distance d
export function splitRouteAtDistance(route, distMeters) {
  const sample = sampleRouteAtDistance(route, distMeters);
  const completed = route.coordinates.slice(0, sample.segIndex + 1);
  completed.push([sample.lng, sample.lat]);

  const remaining = [[sample.lng, sample.lat]];
  for (let i = sample.segIndex + 1; i < route.coordinates.length; i++) {
    remaining.push(route.coordinates[i]);
  }
  return { completed, remaining, sample };
}

// Project a live GPS coordinate onto the nearest point of the route
export function projectPointOntoRoute(route, lng, lat) {
  const pt = [lng, lat];
  let bestDist = Infinity;
  let bestAlong = 0;
  let bestIdx = 0;
  const coords = route.coordinates;

  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    // Local flat approximation (accurate over short segments)
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const ax = (a[0] - pt[0]) * cosLat;
    const ay = a[1] - pt[1];
    const bx = (b[0] - pt[0]) * cosLat;
    const by = b[1] - pt[1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }
    const proj = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = distanceMeters(pt, proj);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      bestAlong =
        route.cumDistances[i] +
        (route.cumDistances[i + 1] - route.cumDistances[i]) * t;
    }
  }
  return { offRouteMeters: bestDist, alongMeters: bestAlong, segIndex: bestIdx };
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '0 m';
  if (meters < 950) {
    const rounded = meters < 50 ? Math.round(meters / 5) * 5 : Math.round(meters / 10) * 10;
    return `${Math.max(0, rounded)} m`;
  }
  const km = meters / 1000;
  return `${km >= 10 ? km.toFixed(0) : km.toFixed(1).replace('.', ',')} km`;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 phút';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export function formatArrivalClock(secondsFromNow) {
  const eta = new Date(Date.now() + Math.max(0, secondsFromNow) * 1000);
  const hh = String(eta.getHours()).padStart(2, '0');
  const mm = String(eta.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}
