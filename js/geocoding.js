// Vietnamese place search & reverse geocoding using Photon (primary) + Nominatim (fallback)
import { PHOTON_URL, NOMINATIM_URL } from './config.js';
import { distanceMeters } from './routing.js';

export const POI_CATEGORIES = {
  fuel: { label: 'Cây xăng', overpass: '["amenity"="fuel"]', query: 'cây xăng' },
  restaurant: { label: 'Nhà hàng', overpass: '["amenity"~"restaurant|fast_food"]', query: 'nhà hàng' },
  cafe: { label: 'Cà phê', overpass: '["amenity"="cafe"]', query: 'cà phê' },
  hospital: { label: 'Bệnh viện', overpass: '["amenity"~"hospital|clinic|pharmacy"]', query: 'bệnh viện' },
  atm: { label: 'ATM', overpass: '["amenity"~"atm|bank"]', query: 'ATM' },
  parking: { label: 'Gửi xe', overpass: '["amenity"~"parking|bicycle_parking|motorcycle_parking"]', query: 'bãi gửi xe' }
};

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

export async function searchPlaces(query, biasCenter = { lng: 106.7009, lat: 10.7769 }, limit = 7) {
  const q = query.trim();
  if (!q) return [];

  // Primary: Photon (fast, typo-tolerant OSM autocomplete)
  try {
    const url = `${PHOTON_URL}/api/?q=${encodeURIComponent(q)}&limit=${limit}&lat=${biasCenter.lat}&lon=${biasCenter.lng}&lang=default`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      const features = data.features || [];
      const parsed = features
        .map((f) => {
          const p = f.properties || {};
          const [lng, lat] = f.geometry.coordinates;
          const name = p.name || p.street || p.city || 'Địa điểm';
          const parts = [p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street, p.district, p.city, p.state]
            .filter(Boolean)
            .filter((v, i, arr) => v !== name && arr.indexOf(v) === i);
          return {
            name,
            subtitle: parts.slice(0, 3).join(', ') || p.country || 'Việt Nam',
            lng,
            lat
          };
        })
        .filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: Nominatim
  try {
    const url = `${NOMINATIM_URL}/search?format=json&q=${encodeURIComponent(q)}&limit=6&accept-language=vi&countrycodes=vn`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const list = await res.json();
    return list.map((item) => {
      const parts = item.display_name.split(',').map((s) => s.trim());
      return {
        name: parts[0],
        subtitle: parts.slice(1, 4).join(', '),
        lng: parseFloat(item.lon),
        lat: parseFloat(item.lat)
      };
    });
  } catch {
    return [];
  }
}

export async function reverseGeocode(lng, lat) {
  try {
    const url = `${NOMINATIM_URL}/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=vi&zoom=17`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data && data.display_name) {
        const parts = data.display_name.split(',').map((s) => s.trim());
        return {
          name: parts[0] || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          subtitle: parts.slice(1, 3).join(', '),
          lng,
          lat
        };
      }
    }
  } catch {
    // Ignore
  }
  return {
    name: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    subtitle: 'Điểm đã chọn trên bản đồ',
    lng,
    lat
  };
}

/**
 * Search nearby POIs around a center point via Overpass (OSM) with Photon fallback,
 * sorted strictly from nearest to farthest by Haversine distance.
 */
export async function searchNearbyPois(categoryKey, center, radiusMeters = 5000) {
  const cat = POI_CATEGORIES[categoryKey];
  if (!cat || !center) return [];

  const originCoord = [center.lng, center.lat];
  let items = [];

  // Primary: Overpass API for accurate OSM amenity nodes/ways around GPS point
  try {
    const query = `[out:json][timeout:12];(node${cat.overpass}(around:${radiusMeters},${center.lat},${center.lng});way${cat.overpass}(around:${radiusMeters},${center.lat},${center.lng}););out center 80;`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12500);
    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      const elements = data.elements || [];
      items = elements
        .map((el) => {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const tags = el.tags || {};
          const name = tags['name:vi'] || tags.name || tags.brand || tags.operator || cat.label;
          const addrParts = [
            tags['addr:housenumber'] && tags['addr:street']
              ? `${tags['addr:housenumber']} ${tags['addr:street']}`
              : tags['addr:street'],
            tags['addr:subdistrict'] || tags['addr:quarter'],
            tags['addr:district'] || tags['addr:city']
          ].filter(Boolean);
          const subtitle = addrParts.join(', ') || tags.brand || tags.operator || `${cat.label} gần bạn`;
          return {
            name,
            subtitle,
            lng,
            lat,
            distanceMeters: distanceMeters(originCoord, [lng, lat])
          };
        })
        .filter(Boolean);
    }
  } catch {
    // Fall through to Photon
  }

  // Fallback: Photon biased to center
  if (items.length === 0) {
    const fallbackList = await searchPlaces(cat.query, center, 30);
    items = fallbackList.map((p) => ({
      ...p,
      distanceMeters: distanceMeters(originCoord, [p.lng, p.lat])
    }));
  }

  // Deduplicate entries with same name within ~40m and sort nearest -> farthest within radius
  items.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const deduped = [];
  for (const item of items) {
    if (item.distanceMeters > radiusMeters) continue;
    const duplicate = deduped.some(
      (kept) =>
        kept.name.toLowerCase() === item.name.toLowerCase() &&
        distanceMeters([kept.lng, kept.lat], [item.lng, item.lat]) < 40
    );
    if (!duplicate) deduped.push(item);
    if (deduped.length >= 45) break;
  }
  return deduped;
}
