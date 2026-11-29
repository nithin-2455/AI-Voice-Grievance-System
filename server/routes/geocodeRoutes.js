/**
 * @file geocodeRoutes.js
 * @description Server-side geocoding proxy using OpenStreetMap Nominatim.
 * Respects Nominatim usage policies (User-Agent header, polite throttling, in-memory TTL cache),
 * validates coordinates, and returns a standardized location object.
 */

import { Router } from 'express';

const router = Router();

const NOMINATIM_BASE_URL = process.env.NOMINATIM_BASE_URL || 'https://nominatim.openstreetmap.org';
const USER_AGENT = process.env.GEOCODER_USER_AGENT || 'NagarMitra-AI/1.0 (civic-grievance-platform)';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MIN_INTERVAL_MS = 1050; // Polite 1 req/sec throttle for Nominatim

const geocodeCache = new Map();
let lastUpstreamRequestAt = 0;

export function isValidLatitude(lat) {
  return typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

export function isValidLongitude(lng) {
  return typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

function cleanDistrictName(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/\s+district$/i, '').trim();
}

export function normalizeNominatimResult(item, locationSource = 'geocoded') {
  if (!item) return null;
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return null;
  }

  const addr = item.address || {};
  const district = cleanDistrictName(
    addr.state_district ||
      addr.county ||
      addr.city_district ||
      addr.district ||
      addr.city ||
      ''
  );
  const village = (
    addr.suburb ||
    addr.village ||
    addr.town ||
    addr.neighbourhood ||
    addr.hamlet ||
    addr.municipality ||
    addr.city ||
    ''
  ).trim();

  return {
    address: (item.display_name || '').trim(),
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    district,
    village,
    state: (addr.state || '').trim(),
    country: (addr.country || '').trim(),
    locationSource,
  };
}

function getCached(key) {
  const entry = geocodeCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    geocodeCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCached(key, data) {
  if (geocodeCache.size > 500) {
    const oldestKey = geocodeCache.keys().next().value;
    if (oldestKey) geocodeCache.delete(oldestKey);
  }
  geocodeCache.set(key, { ts: Date.now(), data });
}

function resolveGeocodeLanguage(rawLang) {
  const norm = typeof rawLang === 'string' ? rawLang.trim().toLowerCase() : 'en';
  if (norm === 'ta' || norm.startsWith('ta-')) {
    return { langCode: 'ta', acceptLanguage: 'ta,en;q=0.8', queryParam: 'ta,en' };
  }
  return { langCode: 'en', acceptLanguage: 'en', queryParam: 'en' };
}

async function fetchNominatim(pathWithQuery, acceptLanguage = 'en') {
  const now = Date.now();
  const elapsed = now - lastUpstreamRequestAt;
  if (elapsed < MIN_INTERVAL_MS && process.env.NODE_ENV !== 'test') {
    await new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS - elapsed));
  }
  lastUpstreamRequestAt = Date.now();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${NOMINATIM_BASE_URL}${pathWithQuery}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        'Accept-Language': acceptLanguage,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Geocoding provider returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * GET /api/geocode/search?q=<address>&limit=5
 * Forward geocoding: resolves a typed or spoken address into coordinates & admin metadata.
 */
router.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const limit = Math.min(Math.max(parseInt(req.query.limit || '5', 10) || 5, 1), 8);
  const lang = resolveGeocodeLanguage(req.query.lang);

  if (q.length < 3) {
    return res.status(400).json({
      success: false,
      error: 'ADDRESS_TOO_SHORT',
      message: 'Please enter at least 3 characters for address search.',
    });
  }

  const cacheKey = `search:${lang.langCode}:${q.toLowerCase()}:${limit}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return res.status(200).json({ success: true, results: cached, cached: true });
  }

  try {
    const params = new URLSearchParams({
      q,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(limit),
      countrycodes: 'in',
      'accept-language': lang.queryParam,
    });
    const raw = await fetchNominatim(`/search?${params.toString()}`, lang.acceptLanguage);
    const results = Array.isArray(raw)
      ? raw.map((item) => normalizeNominatimResult(item, 'geocoded')).filter(Boolean)
      : [];

    setCached(cacheKey, results);
    return res.status(200).json({ success: true, results });
  } catch (err) {
    return res.status(502).json({
      success: false,
      error: 'GEOCODING_PROVIDER_ERROR',
      message: err.name === 'AbortError'
        ? 'Geocoding request timed out. Please try again.'
        : (err.message || 'Unable to reach geocoding service.'),
    });
  }
});

/**
 * GET /api/geocode/reverse?lat=<lat>&lng=<lng>
 * Reverse geocoding: resolves GPS or map-pin coordinates into a readable address & admin metadata.
 */
router.get('/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const lang = resolveGeocodeLanguage(req.query.lang);

  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_COORDINATES',
      message: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.',
    });
  }

  const cacheKey = `reverse:${lang.langCode}:${lat.toFixed(5)}:${lng.toFixed(5)}`;
  const cached = getCached(cacheKey);
  if (cached) {
    return res.status(200).json({ success: true, location: cached, cached: true });
  }

  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      addressdetails: '1',
      'accept-language': lang.queryParam,
    });
    const raw = await fetchNominatim(`/reverse?${params.toString()}`, lang.acceptLanguage);
    const location = normalizeNominatimResult(raw, 'GPS');
    if (!location) {
      return res.status(404).json({
        success: false,
        error: 'ADDRESS_NOT_FOUND',
        message: 'No readable address found for these coordinates.',
      });
    }

    setCached(cacheKey, location);
    return res.status(200).json({ success: true, location });
  } catch (err) {
    return res.status(502).json({
      success: false,
      error: 'GEOCODING_PROVIDER_ERROR',
      message: err.name === 'AbortError'
        ? 'Reverse geocoding timed out. Please try again.'
        : (err.message || 'Unable to reach geocoding service.'),
    });
  }
});

export default router;
