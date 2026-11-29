/**
 * @file locationMaster.js
 * @description Scalable Administrative Location Master Data & Geographic Utilities
 * for NagarMitra AI (District -> Village -> GPS Location Hierarchy).
 */

export const LOCATION_SOURCES = {
  GPS: 'GPS',
  MANUAL: 'MANUAL',
};

export const DISTRICT_MASTER_DATA = {
  Salem: {
    id: 'salem',
    name: 'Salem',
    state: 'Tamil Nadu',
    centerLat: 11.6643,
    centerLng: 78.1460,
    villages: [
      { name: 'Attur', lat: 11.5977, lng: 78.5967, zone: 'Attur Division' },
      { name: 'Omalur', lat: 11.7410, lng: 78.0410, zone: 'Omalur Division' },
      { name: 'Mettur', lat: 11.7960, lng: 77.8010, zone: 'Mettur Division' },
      { name: 'Sankari', lat: 11.4850, lng: 77.8680, zone: 'Sankari Division' },
      { name: 'Edappadi', lat: 11.5830, lng: 77.8480, zone: 'Edappadi Division' },
      { name: 'Yercaud', lat: 11.7753, lng: 78.2093, zone: 'Hills Division' },
      { name: 'Suramangalam', lat: 11.6811, lng: 78.1189, zone: 'North Zone' },
      { name: 'Alagapuram', lat: 11.6784, lng: 78.1402, zone: 'North-East Zone' },
      { name: 'Hasthampatti', lat: 11.6738, lng: 78.1565, zone: 'Central Zone' },
      { name: 'Ammapet', lat: 11.6558, lng: 78.1742, zone: 'East Zone' },
      { name: 'Kannankurichi', lat: 11.7102, lng: 78.1714, zone: 'North Zone' },
      { name: 'Kondalampatti', lat: 11.6212, lng: 78.1255, zone: 'South Zone' },
      { name: 'Fairlands', lat: 11.6705, lng: 78.1390, zone: 'West-Central Zone' },
      { name: 'Meyyanur', lat: 11.6680, lng: 78.1290, zone: 'West Zone' },
      { name: 'Gorimedu', lat: 11.7011, lng: 78.1633, zone: 'North-East Zone' },
      { name: 'Steel Plant', lat: 11.6385, lng: 78.0491, zone: 'Far West Zone' },
    ],
  },
  Coimbatore: {
    id: 'coimbatore',
    name: 'Coimbatore',
    state: 'Tamil Nadu',
    centerLat: 11.0168,
    centerLng: 76.9558,
    villages: [
      { name: 'Pollachi', lat: 10.6609, lng: 77.0089, zone: 'Pollachi Division' },
      { name: 'Mettupalayam', lat: 11.3000, lng: 76.9500, zone: 'Mettupalayam Division' },
      { name: 'Sulur', lat: 11.0280, lng: 77.1260, zone: 'Sulur Division' },
      { name: 'Annur', lat: 11.2330, lng: 77.1330, zone: 'Annur Division' },
      { name: 'Valparai', lat: 10.3204, lng: 76.9554, zone: 'Valparai Division' },
      { name: 'Peelamedu', lat: 11.0267, lng: 77.0125, zone: 'East Zone' },
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9664, zone: 'Central Zone' },
      { name: 'RS Puram', lat: 11.0117, lng: 76.9452, zone: 'West Zone' },
      { name: 'Singanallur', lat: 10.9992, lng: 77.0256, zone: 'South-East Zone' },
      { name: 'Saravanampatti', lat: 11.0805, lng: 76.9958, zone: 'North Zone' },
      { name: 'Kuniyamuthur', lat: 10.9632, lng: 76.9584, zone: 'South Zone' },
      { name: 'Vadavalli', lat: 11.0284, lng: 76.9015, zone: 'West Zone' },
      { name: 'Thudiyalur', lat: 11.0825, lng: 76.9412, zone: 'North-West Zone' },
      { name: 'Kovaipudur', lat: 10.9388, lng: 76.9362, zone: 'South-West Zone' },
      { name: 'Ramanathapuram', lat: 10.9982, lng: 76.9850, zone: 'South-Central Zone' },
    ],
  },
  Erode: {
    id: 'erode',
    name: 'Erode',
    state: 'Tamil Nadu',
    centerLat: 11.3410,
    centerLng: 77.7172,
    villages: [
      { name: 'Perundurai', lat: 11.2750, lng: 77.5850, zone: 'West Zone' },
      { name: 'Bhavani', lat: 11.4467, lng: 77.6833, zone: 'North Zone' },
      { name: 'Gobichettipalayam', lat: 11.4552, lng: 77.4375, zone: 'North-West Zone' },
      { name: 'Surampatti', lat: 11.3280, lng: 77.7120, zone: 'South Zone' },
      { name: 'Veerappanchatram', lat: 11.3550, lng: 77.7210, zone: 'North-Central Zone' },
      { name: 'Kasipalayam', lat: 11.3320, lng: 77.7380, zone: 'South-East Zone' },
      { name: 'Modakkurichi', lat: 11.2050, lng: 77.7550, zone: 'South Zone' },
      { name: 'Sathyamangalam', lat: 11.5042, lng: 77.2415, zone: 'Far North-West Zone' },
      { name: 'Kodumudi', lat: 11.0800, lng: 77.8800, zone: 'Far South-East Zone' },
      { name: 'Chennimalai', lat: 11.1680, lng: 77.6080, zone: 'South-West Zone' },
    ],
  },
  Namakkal: {
    id: 'namakkal',
    name: 'Namakkal',
    state: 'Tamil Nadu',
    centerLat: 11.2189,
    centerLng: 78.1674,
    villages: [
      { name: 'Tiruchengode', lat: 11.3800, lng: 77.8900, zone: 'West Zone' },
      { name: 'Rasipuram', lat: 11.4600, lng: 78.1700, zone: 'North Zone' },
      { name: 'Paramathi Velur', lat: 11.0700, lng: 78.0100, zone: 'South-West Zone' },
      { name: 'Sendamangalam', lat: 11.2900, lng: 78.2400, zone: 'North-East Zone' },
      { name: 'Kolli Hills', lat: 11.2500, lng: 78.3400, zone: 'East Hill Zone' },
      { name: 'Kumarapalayam', lat: 11.4400, lng: 77.7000, zone: 'Far West Zone' },
      { name: 'Mohanur', lat: 11.0500, lng: 78.1400, zone: 'South Zone' },
      { name: 'Puduchatram', lat: 11.3500, lng: 78.1600, zone: 'Central-North Zone' },
      { name: 'Vennandur', lat: 11.5200, lng: 78.1200, zone: 'North-West Zone' },
      { name: 'Erumaipatti', lat: 11.1800, lng: 78.2900, zone: 'South-East Zone' },
    ],
  },
  Chennai: {
    id: 'chennai',
    name: 'Chennai',
    state: 'Tamil Nadu',
    centerLat: 13.0827,
    centerLng: 80.2707,
    villages: [
      { name: 'T. Nagar', lat: 13.0418, lng: 80.2341, zone: 'Central Zone' },
      { name: 'Mylapore', lat: 13.0368, lng: 80.2676, zone: 'South Zone' },
      { name: 'Adyar', lat: 13.0012, lng: 80.2565, zone: 'South Zone' },
      { name: 'Velachery', lat: 12.9815, lng: 80.2180, zone: 'South-Central Zone' },
      { name: 'Anna Nagar', lat: 13.0850, lng: 80.2101, zone: 'North-West Zone' },
      { name: 'Guindy', lat: 13.0067, lng: 80.2025, zone: 'South-West Zone' },
      { name: 'Tambaram', lat: 12.9249, lng: 80.1000, zone: 'Far South Zone' },
      { name: 'Alwarpet', lat: 13.0333, lng: 80.2500, zone: 'Central-South Zone' },
      { name: 'Nungambakkam', lat: 13.0569, lng: 80.2425, zone: 'Central Zone' },
      { name: 'Royapettah', lat: 13.0538, lng: 80.2625, zone: 'East Zone' },
    ],
  },
  Madurai: {
    id: 'madurai',
    name: 'Madurai',
    state: 'Tamil Nadu',
    centerLat: 9.9252,
    centerLng: 78.1198,
    villages: [
      { name: 'Anna Nagar', lat: 9.9190, lng: 78.1480, zone: 'East Zone' },
      { name: 'K.K. Nagar', lat: 9.9320, lng: 78.1550, zone: 'North-East Zone' },
      { name: 'Simmakkal', lat: 9.9270, lng: 78.1210, zone: 'Central Zone' },
      { name: 'Goripalayam', lat: 9.9330, lng: 78.1320, zone: 'North-Central Zone' },
      { name: 'Thirunagar', lat: 9.8790, lng: 78.0710, zone: 'South-West Zone' },
      { name: 'Sellur', lat: 9.9430, lng: 78.1150, zone: 'North Zone' },
      { name: 'Mattuthavani', lat: 9.9450, lng: 78.1630, zone: 'North-East Zone' },
      { name: 'Villapuram', lat: 9.8970, lng: 78.1240, zone: 'South Zone' },
      { name: 'Teppakulam', lat: 9.9140, lng: 78.1520, zone: 'South-East Zone' },
      { name: 'Pasumalai', lat: 9.8920, lng: 78.0830, zone: 'South-West Zone' },
    ],
  },
  Tiruchirappalli: {
    id: 'tiruchirappalli',
    name: 'Tiruchirappalli',
    state: 'Tamil Nadu',
    centerLat: 10.7905,
    centerLng: 78.7047,
    villages: [
      { name: 'Thillai Nagar', lat: 10.8240, lng: 78.6860, zone: 'West Zone' },
      { name: 'Srirangam', lat: 10.8630, lng: 78.6970, zone: 'North Zone' },
      { name: 'K.K. Nagar', lat: 10.7780, lng: 78.7060, zone: 'South Zone' },
      { name: 'Cantonment', lat: 10.8060, lng: 78.6880, zone: 'Central Zone' },
      { name: 'Ponmalai', lat: 10.7910, lng: 78.7290, zone: 'East Zone' },
      { name: 'Woraiyur', lat: 10.8300, lng: 78.6730, zone: 'North-West Zone' },
      { name: 'Lalgudi', lat: 10.8690, lng: 78.8180, zone: 'Far North-East Zone' },
      { name: 'Ariyamangalam', lat: 10.8030, lng: 78.7360, zone: 'East Zone' },
      { name: 'Crawford', lat: 10.7930, lng: 78.6890, zone: 'South-West Zone' },
      { name: 'Palakarai', lat: 10.8140, lng: 78.6970, zone: 'Central-East Zone' },
    ],
  },
};

/**
 * Returns array of all available district names
 */
export function getDistricts() {
  return Object.keys(DISTRICT_MASTER_DATA);
}

/**
 * Returns array of village names (strings) for a given district
 */
export function getVillagesForDistrict(districtName) {
  if (!districtName || typeof districtName !== 'string') return [];
  const trimmed = districtName.trim();
  const entry = DISTRICT_MASTER_DATA[trimmed];
  if (!entry) {
    // Case-insensitive match fallback
    const key = Object.keys(DISTRICT_MASTER_DATA).find(
      (d) => d.toLowerCase() === trimmed.toLowerCase()
    );
    return key ? DISTRICT_MASTER_DATA[key].villages.map((v) => v.name) : [];
  }
  return entry.villages.map((v) => v.name);
}

/**
 * Returns array of detailed village objects (name, lat, lng, zone) for a given district
 */
export function getVillageObjectsForDistrict(districtName) {
  if (!districtName || typeof districtName !== 'string') return [];
  const trimmed = districtName.trim();
  const entry = DISTRICT_MASTER_DATA[trimmed];
  if (!entry) {
    const key = Object.keys(DISTRICT_MASTER_DATA).find(
      (d) => d.toLowerCase() === trimmed.toLowerCase()
    );
    return key ? DISTRICT_MASTER_DATA[key].villages : [];
  }
  return entry.villages;
}

/**
 * Verifies whether a district and village combination is valid
 */
export function isValidDistrictVillage(districtName, villageName) {
  if (!districtName || !villageName) return false;
  const villages = getVillagesForDistrict(districtName);
  return villages.some(
    (v) => (typeof v === 'string' ? v : v.name).toLowerCase().trim() === villageName.toLowerCase().trim()
  );
}

/**
 * Haversine calculation helper to find nearest administrative district & village from GPS
 */
export function detectDistrictAndVillageFromGPS(lat, lng) {
  if (lat == null || lng == null) return null;
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (isNaN(latNum) || isNaN(lngNum)) return null;

  let nearestDistrict = null;
  let nearestVillage = null;
  let minDistanceMeters = Infinity;

  const R = 6371000.0;
  const rad = Math.PI / 180.0;

  for (const [distName, distData] of Object.entries(DISTRICT_MASTER_DATA)) {
    for (const village of distData.villages) {
      const dLat = (village.lat - latNum) * rad;
      const dLng = (village.lng - lngNum) * rad;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(latNum * rad) * Math.cos(village.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const dist = R * c;

      if (dist < minDistanceMeters) {
        minDistanceMeters = dist;
        nearestDistrict = distName;
        nearestVillage = village.name;
      }
    }
  }

  // If closest center is within a reasonable distance (<= 50km), return detected administrative grouping
  if (nearestDistrict && minDistanceMeters <= 50000) {
    return {
      district: nearestDistrict,
      village: nearestVillage,
      distanceMeters: Math.round(minDistanceMeters),
      matched: true,
    };
  }

  // Do not silently invent district/village if GPS coordinates are far or out of bounds
  return {
    district: null,
    village: null,
    distanceMeters: Math.round(minDistanceMeters),
    matched: false,
  };
}

/**
 * Legacy Ward-to-Location Backward-Compatibility Mapper
 * Preserves legacy records that contain Ward/Zone while providing structured district/village metadata
 */
export function mapLegacyWardToLocation(ward) {
  if (!ward) {
    return {
      district: 'Salem',
      village: 'Suramangalam',
      legacyWard: null,
    };
  }

  const wardLower = ward.toLowerCase();
  if (wardLower.includes('hastampatti') || wardLower.includes('hasthampatti')) {
    return { district: 'Salem', village: 'Hasthampatti', legacyWard: ward };
  }
  if (wardLower.includes('ward 4') || wardLower.includes('north zone')) {
    return { district: 'Salem', village: 'Suramangalam', legacyWard: ward };
  }
  if (wardLower.includes('ward 8') || wardLower.includes('central zone')) {
    return { district: 'Salem', village: 'Hasthampatti', legacyWard: ward };
  }
  if (wardLower.includes('ward 12') || wardLower.includes('south zone')) {
    return { district: 'Salem', village: 'Kondalampatti', legacyWard: ward };
  }
  if (wardLower.includes('ward 16') || wardLower.includes('east zone')) {
    return { district: 'Salem', village: 'Ammapet', legacyWard: ward };
  }
  if (wardLower.includes('ward 18') || wardLower.includes('west zone')) {
    return { district: 'Salem', village: 'Meyyanur', legacyWard: ward };
  }

  return {
    district: 'Salem',
    village: 'Suramangalam',
    legacyWard: ward,
  };
}

/**
 * Returns formatted location label for public or administrative display
 */
export function formatLocation(locOrGrievance) {
  if (!locOrGrievance) return 'Municipal Area';
  const loc = locOrGrievance.location || locOrGrievance;
  const village = loc.village || locOrGrievance.village;
  const district = loc.district || locOrGrievance.district;
  const landmark = loc.landmark || locOrGrievance.landmark;

  if (landmark && village && district) {
    return `${landmark}, ${village}, ${district}`;
  }
  if (village && district) {
    return `${village}, ${district}`;
  }
  if (district) {
    return district;
  }
  if (loc.generalizedLocation) {
    return loc.generalizedLocation;
  }
  if (loc.ward || locOrGrievance.ward) {
    return loc.ward || locOrGrievance.ward;
  }
  return 'Municipal Area';
}
