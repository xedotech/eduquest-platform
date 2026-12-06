// CORS middleware for Cloudflare Workers

const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:5173';

export function parseAllowedOrigins(env) {
  const raw = env?.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGIN;
  const origins = String(raw)
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin && origin !== '*');
  return origins.length > 0 ? origins : [DEFAULT_ALLOWED_ORIGIN];
}

export function getCORSHeaders(request, env) {
  const allowedOrigins = parseAllowedOrigins(env);
  const requestOrigin = request?.headers?.get?.('Origin');

  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };

  if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
    headers['Access-Control-Allow-Origin'] = requestOrigin;
  } else if (!requestOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigins[0];
  }

  return headers;
}

export const corsHeaders = {
  'Access-Control-Allow-Origin': DEFAULT_ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin',
};

export function handleCORS(request, env) {
  return new Response(null, {
    status: 204,
    headers: getCORSHeaders(request, env),
  });
}

export function addCORSHeaders(response, request, env) {
  const headers = getCORSHeaders(request, env);
  Object.entries(headers).forEach(([key, value]) => {
    response.headers.set(key, value);
  });
  if (!headers['Access-Control-Allow-Origin']) {
    response.headers.delete('Access-Control-Allow-Origin');
  }
  return response;
}
