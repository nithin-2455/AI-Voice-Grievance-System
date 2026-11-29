/**
 * @file locationService.js
 * @description Unified Location & Geocoding Service for NagarMitra AI.
 * Standardizes GPS, manual address entry, and voice-based address entry into one
 * validated location contract with real latitude/longitude coordinates.
 */

import { detectDistrictAndVillageFromGPS } from '../models/locationMaster.js';
import { getApiBaseUrl } from '../config/apiConfig.js';

export function validateCoordinates(latitude, longitude) {
  if (
    latitude === null || latitude === undefined || latitude === '' ||
    longitude === null || longitude === undefined || longitude === ''
  ) {
    return false;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lng < -180 || lng > 180) return false;
  return true;
}

/**
 * Build and validate a standardized location object.
 * Never fabricates or hardcodes coordinates.
 */
export function buildStandardizedLocation({
  address = '',
  latitude,
  longitude,
  district = '',
  village = '',
  state = '',
  country = '',
  locationSource = 'geocoded',
  isLocationConfirmed = false,
  accuracy = null,
}) {
  if (!validateCoordinates(latitude, longitude)) {
    throw new Error('Valid latitude (-90 to 90) and longitude (-180 to 180) are required.');
  }

  const lat = Number(latitude);
  const lng = Number(longitude);

  // Enrich district/village from local master data if geocoder omitted them
  let resolvedDistrict = String(district || '').trim();
  let resolvedVillage = String(village || '').trim();
  if (!resolvedDistrict || !resolvedVillage) {
    const localMatch = detectDistrictAndVillageFromGPS(lat, lng);
    if (localMatch && localMatch.matched) {
      if (!resolvedDistrict) resolvedDistrict = localMatch.district || '';
      if (!resolvedVillage) resolvedVillage = localMatch.village || '';
    }
  }

  return {
    address: String(address || '').trim() || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    district: resolvedDistrict,
    village: resolvedVillage,
    state: String(state || '').trim(),
    country: String(country || '').trim(),
    locationSource: locationSource || 'geocoded',
    isLocationConfirmed: Boolean(isLocationConfirmed),
    ...(accuracy != null && Number.isFinite(Number(accuracy)) ? { accuracy: Number(accuracy) } : {}),
  };
}

/**
 * Forward geocode a typed or spoken address via backend /api/geocode/search.
 * Returns an array of standardized location candidates. Never fabricates coordinates.
 */
export async function forwardGeocode(addressQuery, { limit = 5, signal, language = 'en' } = {}) {
  const cleanQuery = typeof addressQuery === 'string' ? addressQuery.trim() : '';
  if (cleanQuery.length < 3) {
    throw new Error('Please enter at least 3 characters for the address.');
  }

  const params = new URLSearchParams({
    q: cleanQuery,
    limit: String(limit),
    lang: language === 'ta' ? 'ta' : 'en',
  });

  const res = await fetch(`${getApiBaseUrl()}/api/geocode/search?${params.toString()}`, {
    signal,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.message || 'Unable to resolve address. Please try again.');
  }

  const normalized = (Array.isArray(data.results) ? data.results : [])
    .filter((item) => validateCoordinates(item.latitude, item.longitude))
    .map((item) =>
      buildStandardizedLocation({
        ...item,
        locationSource: 'geocoded',
        isLocationConfirmed: false,
      })
    );

  if (normalized.length === 0) {
    throw new Error('Address not found. Please include a landmark, village/area, or district and try again.');
  }

  return normalized;
}

/**
 * Reverse geocode coordinates into a readable address & admin metadata via /api/geocode/reverse.
 */
export async function reverseGeocode(
  latitude,
  longitude,
  { signal, accuracy = null, locationSource = 'GPS', language = 'en' } = {}
) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!validateCoordinates(lat, lng)) {
    throw new Error('Invalid GPS coordinates.');
  }

  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    lang: language === 'ta' ? 'ta' : 'en',
  });

  let rawLocation = null;
  try {
    const res = await fetch(`${getApiBaseUrl()}/api/geocode/reverse?${params.toString()}`, {
      signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success && data.location) {
      rawLocation = data.location;
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    // Fallback below only uses the real GPS coordinates with local district/village lookup (never fabricates coords)
  }

  const localMatch = detectDistrictAndVillageFromGPS(lat, lng);
  return buildStandardizedLocation({
    address:
      rawLocation?.address ||
      (localMatch?.matched ? `${localMatch.village}, ${localMatch.district}, Tamil Nadu, India` : `${lat.toFixed(5)}, ${lng.toFixed(5)}`),
    latitude: lat,
    longitude: lng,
    district: rawLocation?.district || (localMatch?.matched ? localMatch.district : ''),
    village: rawLocation?.village || (localMatch?.matched ? localMatch.village : ''),
    state: rawLocation?.state || (localMatch?.matched ? 'Tamil Nadu' : ''),
    country: rawLocation?.country || (localMatch?.matched ? 'India' : ''),
    locationSource,
    isLocationConfirmed: false,
    accuracy,
  });
}

/**
 * Acquire current browser GPS coordinates.
 */
export function getCurrentPosition(options = { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser. Please enter or speak the address instead.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        if (!validateCoordinates(latitude, longitude)) {
          reject(new Error('Browser returned invalid GPS coordinates.'));
          return;
        }
        resolve({
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
          accuracy,
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(new Error('Location permission denied. Please enter or speak the issue address manually.'));
        } else if (err.code === 3) {
          reject(new Error('GPS request timed out. Please try again or enter the address manually.'));
        } else {
          reject(new Error(err.message || 'Location unavailable. Please enter the address manually.'));
        }
      },
      options
    );
  });
}

export const locationService = {
  validateCoordinates,
  buildStandardizedLocation,
  forwardGeocode,
  reverseGeocode,
  getCurrentPosition,
};

export default locationService;
