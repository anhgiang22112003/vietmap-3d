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

function isInVietnam(lng, lat) {
  return Number.isFinite(lng) && Number.isFinite(lat) && lng >= 102.0 && lng <= 109.7 && lat >= 8.1 && lat <= 23.6;
}

function formatPhotonAddress(p, name) {
  const streetLine = p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street;
  const parts = [streetLine, p.locality, p.suburb, p.district, p.county, p.city, p.state]
    .filter(Boolean)
    .filter((v, i, arr) => v !== name && arr.indexOf(v) === i);
  return parts.slice(0, 4).join(', ') || p.country || 'Việt Nam';
}

function formatNominatimResult(item) {
  const addr = item.address || {};
  const parts = (item.display_name || '').split(',').map((s) => s.trim()).filter(Boolean);
  const name =
    item.namedetails?.['name:vi'] ||
    item.namedetails?.name ||
    item.name ||
    parts[0] ||
    'Địa điểm';

  const streetLine = addr.house_number && addr.road ? `${addr.house_number} ${addr.road}` : addr.road;
  const structured = [
    streetLine,
    addr.quarter || addr.suburb || addr.neighbourhood || addr.village || addr.hamlet,
    addr.city_district || addr.district || addr.county || addr.town,
    addr.city || addr.state || addr.province
  ]
    .filter(Boolean)
    .filter((v, i, arr) => v !== name && arr.indexOf(v) === i);

  const fallbackSub = parts.filter((v) => v !== name).slice(0, 4).join(', ');
  return {
    name,
    subtitle: structured.length >= 2 ? structured.join(', ') : fallbackSub || 'Việt Nam',
    lng: parseFloat(item.lon),
    lat: parseFloat(item.lat)
  };
}

function formatOsmTagsAddress(tags = {}) {
  if (tags['addr:full']) return tags['addr:full'];
  const streetLine =
    tags['addr:housenumber'] && tags['addr:street']
      ? `${tags['addr:housenumber']} ${tags['addr:street']}`
      : tags['addr:street'];
  const parts = [
    streetLine,
    tags['addr:subdistrict'] || tags['addr:ward'] || tags['addr:quarter'] || tags['addr:village'] || tags['addr:hamlet'],
    tags['addr:district'] || tags['addr:county'],
    tags['addr:city'] || tags['addr:province']
  ]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i);
  return parts.join(', ');
}

function escapeOverpassRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeVnText(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function scorePlaceMatch(item, fullQueryNorm, streetQueryNorm, houseNum) {
  const hayName = normalizeVnText(item.name);
  const haySub = normalizeVnText(item.subtitle);
  const hayAll = `${hayName} ${haySub}`;

  let score = 0;
  if (hayName === fullQueryNorm) {
    score += 110;
  } else if (hayName.startsWith(fullQueryNorm)) {
    score += 90;
  } else if (hayName.includes(fullQueryNorm)) {
    score += 75;
  }

  const targetStreet = streetQueryNorm || fullQueryNorm;
  const tokens = targetStreet.split(' ').filter((t) => t.length >= 2);
  let tokenHits = 0;
  for (const t of tokens) {
    if (hayAll.includes(t)) tokenHits++;
  }
  const streetRatio = tokens.length ? tokenHits / tokens.length : 0;

  if (hayName === targetStreet || hayAll.includes(targetStreet)) {
    score += 65;
  } else {
    score += streetRatio * 45;
  }

  if (houseNum) {
    const houseRe = new RegExp(`(^|\\s|,)${escapeOverpassRegex(houseNum)}(\\s|,|$)`, 'i');
    const hasHouse = houseRe.test(hayAll);
    if (hasHouse && streetRatio >= 0.8) {
      score += 50; // Exact house number + exact street!
    } else if (hasHouse && streetRatio < 0.5) {
      score -= 25; // Wrong street that merely shares the house number
    }
  }

  // Slight proximity bonus within 30km
  if (Number.isFinite(item.distanceMeters)) {
    score += Math.max(0, 12 - item.distanceMeters / 3000);
  }
  return score;
}

export async function searchPlaces(query, biasCenter = { lng: 106.7009, lat: 10.7769 }, limit = 10) {
  const q = query.trim();
  if (!q) return [];
  const originCoord = [biasCenter.lng, biasCenter.lat];

  const houseMatch = q.match(/^(\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)?)\s+(.+)$/);
  const houseNum = houseMatch ? houseMatch[1] : null;
  const streetOnly = houseMatch ? houseMatch[2].trim() : null;

  const fetchPhoton = async (queryText) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `${PHOTON_URL}/api/?q=${encodeURIComponent(queryText)}&limit=${limit}&lat=${biasCenter.lat}&lon=${biasCenter.lng}&lang=default`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.features || [])
        .map((f) => {
          const p = f.properties || {};
          const [lng, lat] = f.geometry.coordinates;
          if (!isInVietnam(lng, lat)) return null;
          const baseName = p.name || p.street || p.city || 'Địa điểm';
          const name = p.housenumber && !baseName.includes(p.housenumber) && baseName === p.street
            ? `${p.housenumber} ${baseName}`
            : baseName;
          return {
            name,
            subtitle: formatPhotonAddress(p, name),
            lng,
            lat,
            distanceMeters: distanceMeters(originCoord, [lng, lat])
          };
        })
        .filter(Boolean);
    } finally {
      clearTimeout(timer);
    }
  };

  const fetchNominatim = async (queryText) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const viewbox = `${(biasCenter.lng - 0.35).toFixed(4)},${(biasCenter.lat + 0.35).toFixed(4)},${(biasCenter.lng + 0.35).toFixed(4)},${(biasCenter.lat - 0.35).toFixed(4)}`;
      const url = `${NOMINATIM_URL}/search?format=jsonv2&q=${encodeURIComponent(queryText)}&limit=${Math.min(limit, 8)}&accept-language=vi&countrycodes=vn&addressdetails=1&namedetails=1&viewbox=${viewbox}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) return [];
      const list = await res.json();
      return list
        .map((item) => {
          const parsed = formatNominatimResult(item);
          if (!Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lng)) return null;
          return {
            ...parsed,
            distanceMeters: distanceMeters(originCoord, [parsed.lng, parsed.lat])
          };
        })
        .filter(Boolean);
    } finally {
      clearTimeout(timer);
    }
  };

  const tasks = [fetchPhoton(q), fetchNominatim(q)];
  if (houseNum && streetOnly && streetOnly.length >= 3) {
    tasks.push(fetchPhoton(streetOnly), fetchNominatim(streetOnly));
  }

  const settled = await Promise.allSettled(tasks);
  let combined = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));

  const fullNorm = normalizeVnText(q);
  const hasStrongNameMatch = combined.some((item) => {
    const n = normalizeVnText(item.name);
    return n === fullNorm || n.includes(fullNorm);
  });

  // Always check Overpass directly on the OSM map within 35km if Photon/Nominatim missed the exact place name
  if ((!hasStrongNameMatch || combined.length === 0) && !houseNum && q.length >= 3) {
    try {
      const safe = escapeOverpassRegex(q);
      const ovQuery = `[out:json][timeout:6];(node["name"~"${safe}",i](around:35000,${biasCenter.lat},${biasCenter.lng});way["name"~"${safe}",i](around:35000,${biasCenter.lat},${biasCenter.lng});node["name:vi"~"${safe}",i](around:35000,${biasCenter.lat},${biasCenter.lng}););out center 18;`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      const res = await fetch(OVERPASS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(ovQuery)}`,
        signal: controller.signal
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const ovItems = (data.elements || [])
          .map((el) => {
            const lat = el.lat ?? el.center?.lat;
            const lng = el.lon ?? el.center?.lon;
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            const tags = el.tags || {};
            const name = tags['name:vi'] || tags.name || 'Địa điểm';
            const addr = formatOsmTagsAddress(tags);
            return {
              name,
              subtitle: addr || 'Đang lấy địa chỉ gần nhất...',
              needsReverseAddr: !addr,
              lng,
              lat,
              distanceMeters: distanceMeters(originCoord, [lng, lat])
            };
          })
          .filter(Boolean);
        combined = combined.concat(ovItems);
      }
    } catch {
      // Ignore Overpass fallback errors
    }
  }

  // Deduplicate keeping entries with the clearest/longest street address
  const deduped = [];
  for (const item of combined) {
    const existingIdx = deduped.findIndex(
      (k) =>
        k.name.toLowerCase() === item.name.toLowerCase() &&
        distanceMeters([k.lng, k.lat], [item.lng, item.lat]) < 120
    );
    if (existingIdx === -1) {
      deduped.push(item);
    } else if ((item.subtitle || '').length > (deduped[existingIdx].subtitle || '').length) {
      deduped[existingIdx] = item;
    }
  }

  const streetNorm = streetOnly ? normalizeVnText(streetOnly) : null;

  deduped.forEach((item) => {
    item._score = scorePlaceMatch(item, fullNorm, streetNorm, houseNum);
  });
  deduped.sort((a, b) => b._score - a._score);

  // If user typed a house number (e.g. "160 đường láng") and the exact house isn't mapped on that street,
  // annotate the matching street result clearly so the user knows!
  const houseRe = houseNum ? new RegExp(`(^|\\s|,)${escapeOverpassRegex(houseNum)}(\\s|,|$)`, 'i') : null;
  const cleaned = deduped.slice(0, limit).map(({ _score, ...rest }) => {
    if (houseNum && streetNorm && normalizeVnText(`${rest.name} ${rest.subtitle}`).includes(streetNorm)) {
      const hasExactHouse = houseRe.test(normalizeVnText(`${rest.name} ${rest.subtitle}`));
      if (!hasExactHouse) {
        return {
          ...rest,
          subtitle: `Chưa có số ${houseNum} trên OSM · ${rest.subtitle}`
        };
      }
    }
    return rest;
  });

  return cleaned;
}

export async function reverseGeocode(lng, lat) {
  try {
    const url = `${NOMINATIM_URL}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=vi&zoom=18&addressdetails=1&namedetails=1`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data && data.display_name) {
        const formatted = formatNominatimResult(data);
        return {
          name: formatted.name,
          subtitle: formatted.subtitle,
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
          const osmAddr = formatOsmTagsAddress(tags);
          const subtitle = osmAddr || tags.brand || tags.operator || `${cat.label} gần bạn`;
          return {
            name,
            subtitle,
            needsReverseAddr: !osmAddr,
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

/**
 * Fetch real geotagged photos around a coordinate from Wikimedia Commons (free, CORS-friendly).
 */
export async function fetchNearbyAreaPhotos(lng, lat, radiusMeters = 450) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggscoord=${lat}|${lng}&ggsradius=${radiusMeters}&ggslimit=6&ggsnamespace=6` +
      `&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json&origin=*`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = Object.values(data.query?.pages || {});
    return pages
      .map((p) => {
        const info = p.imageinfo?.[0];
        if (!info || !info.thumburl) return null;
        if (info.mime && !info.mime.startsWith('image/')) return null;
        const rawTitle = (p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
        return {
          title: rawTitle,
          thumbUrl: info.thumburl,
          fullUrl: info.url || info.thumburl
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
