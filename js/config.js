// Core configuration, Vietnamese city hubs, quick routes, and vehicle profiles

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const ESRI_SATELLITE_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const VALHALLA_URL = 'https://valhalla1.openstreetmap.de/route';
export const OSRM_URL = 'https://router.project-osrm.org/route/v1';
export const PHOTON_URL = 'https://photon.komoot.io';
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';

export const CITIES = {
  hcm: {
    id: 'hcm',
    name: 'TP.HCM',
    fullName: 'TP. Hồ Chí Minh',
    center: [106.7009, 10.7769],
    zoom: 16.4,
    pitch: 58,
    bearing: 28,
    quickRoutes: [
      {
        label: 'Bến Thành → Landmark 81',
        tag: 'Phổ biến',
        from: { name: 'Chợ Bến Thành', lng: 106.6980, lat: 10.7725 },
        to: { name: 'Landmark 81', lng: 106.7218, lat: 10.7950 }
      },
      {
        label: 'Sân bay TSN → Nhà thờ Đức Bà',
        tag: 'Trung tâm',
        from: { name: 'Sân bay Tân Sơn Nhất', lng: 106.6634, lat: 10.8185 },
        to: { name: 'Nhà thờ Đức Bà', lng: 106.6990, lat: 10.7798 }
      },
      {
        label: 'Nguyễn Huệ → Dinh Độc Lập',
        tag: 'Ngắn',
        from: { name: 'Phố đi bộ Nguyễn Huệ', lng: 106.7037, lat: 10.7743 },
        to: { name: 'Dinh Độc Lập', lng: 106.6953, lat: 10.7769 }
      }
    ]
  },
  hanoi: {
    id: 'hanoi',
    name: 'Hà Nội',
    fullName: 'Hà Nội',
    center: [105.8525, 21.0285],
    zoom: 16.3,
    pitch: 58,
    bearing: 15,
    quickRoutes: [
      {
        label: 'Hồ Hoàn Kiếm → Hồ Tây',
        tag: 'Đẹp',
        from: { name: 'Hồ Hoàn Kiếm', lng: 105.8525, lat: 21.0285 },
        to: { name: 'Chùa Trấn Quốc (Hồ Tây)', lng: 105.8368, lat: 21.0478 }
      },
      {
        label: 'Lăng Bác → Nhà hát Lớn',
        tag: 'Trung tâm',
        from: { name: 'Lăng Chủ tịch Hồ Chí Minh', lng: 105.8347, lat: 21.0369 },
        to: { name: 'Nhà hát Lớn Hà Nội', lng: 105.8576, lat: 21.0242 }
      }
    ]
  },
  danang: {
    id: 'danang',
    name: 'Đà Nẵng',
    fullName: 'Đà Nẵng',
    center: [108.2272, 16.0611],
    zoom: 16.2,
    pitch: 58,
    bearing: 35,
    quickRoutes: [
      {
        label: 'Cầu Rồng → Chùa Linh Ứng',
        tag: 'Ven biển',
        from: { name: 'Cầu Rồng', lng: 108.2272, lat: 16.0611 },
        to: { name: 'Chùa Linh Ứng (Sơn Trà)', lng: 108.2775, lat: 16.1003 }
      },
      {
        label: 'Sân bay Đà Nẵng → Biển Mỹ Khê',
        tag: 'Nhanh',
        from: { name: 'Sân bay Đà Nẵng', lng: 108.2022, lat: 16.0539 },
        to: { name: 'Bãi biển Mỹ Khê', lng: 108.2468, lat: 16.0597 }
      }
    ]
  }
};

export const VEHICLES = {
  motorbike: {
    id: 'motorbike',
    label: 'Xe máy',
    shortLabel: 'Xe máy',
    valhallaCosting: 'motor_scooter',
    osrmProfile: 'driving',
    speedFactor: 1.0,
    cruiseKmh: 36,
    maxSimKmh: 48,
    turnKmh: 16,
    color: '#DC2626',
    accent: '#0EA5E9',
    navZoom: 18.2,
    navPitch: 64
  },
  car: {
    id: 'car',
    label: 'Ô tô',
    shortLabel: 'Ô tô',
    valhallaCosting: 'auto',
    osrmProfile: 'driving',
    speedFactor: 1.0,
    cruiseKmh: 44,
    maxSimKmh: 62,
    turnKmh: 18,
    color: '#0F172A',
    accent: '#2563EB',
    navZoom: 17.8,
    navPitch: 62
  }
};

export const MAP_MODES = [
  { id: 'day3d', label: '3D Dễ nhìn' },
  { id: 'night3d', label: 'Ban đêm' },
  { id: 'satellite3d', label: 'Vệ tinh' }
];
