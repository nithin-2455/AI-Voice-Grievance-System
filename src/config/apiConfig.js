/**
 * @file apiConfig.js
 * @description Centralized backend API base URL resolver.
 *
 * - Vercel / external frontend production: requires `VITE_API_BASE_URL`.
 *   Throws loudly if missing in production unless `VITE_ALLOW_RELATIVE_API=true`
 *   (used by the Docker Nginx reverse-proxy build).
 * - Local Vite dev (`import.meta.env.DEV`): uses relative `/api` via Vite proxy.
 * - Non-browser (Node/test) mode: falls back to `process.env.API_BASE_URL` or `http://localhost:5000`.
 */

function normalizeBaseUrl(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    const configuredBase = normalizeBaseUrl(import.meta?.env?.VITE_API_BASE_URL);
    if (configuredBase) {
      return configuredBase;
    }

    const isProd = Boolean(import.meta?.env?.PROD);
    const allowRelative =
      String(import.meta?.env?.VITE_ALLOW_RELATIVE_API || '').toLowerCase() === 'true';

    if (isProd && !allowRelative) {
      throw new Error(
        'Configuration Error: VITE_API_BASE_URL must be set in production when not behind a same-origin /api reverse proxy.'
      );
    }

    return '';
  }

  const nodeBase =
    typeof process !== 'undefined' && process.env?.API_BASE_URL
      ? normalizeBaseUrl(process.env.API_BASE_URL).replace(/\/api\/ai$/i, '')
      : 'http://localhost:5000';
  return nodeBase;
}

export function getApiUrl(routePath) {
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${getApiBaseUrl()}${cleanPath}`;
}
