// Vietnamese place search & reverse geocoding using Photon (primary) + Nominatim (fallback)
import { PHOTON_URL, NOMINATIM_URL } from './config.js';

export async function searchPlaces(query, biasCenter = { lng: 106.7009, lat: 10.7769 }) {
  const q = query.trim();
  if (!q) return [];

  // Primary: Photon (fast, typo-tolerant OSM autocomplete)
  try {
    const url = `${PHOTON_URL}/api/?q=${encodeURIComponent(q)}&limit=7&lat=${biasCenter.lat}&lon=${biasCenter.lng}&lang=default`;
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
