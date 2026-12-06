// Authentication routes for Cloudflare Workers
import { Router } from 'itty-router';
import { createSupabaseClient, extractBearerToken } from '../utils/supabase.js';
import { getCORSHeaders } from '../middleware/cors.js';

const router = Router({ base: '/auth' });

const ALLOWED_PROFILE_FIELDS = ['display_name', 'avatar_url', 'department', 'preferences', 'web3_data'];

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...getCORSHeaders(request, request.env),
    },
  });
}

// Verify JWT token
router.post('/verify', async (request) => {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400, request);
    }

    const token = body?.token;
    if (typeof token !== 'string' || !token.trim()) {
      return jsonResponse({ error: 'No token provided' }, 400, request);
    }

    const supabase = createSupabaseClient(request.env);
    const user = await supabase.verifyJWT(token.trim());

    if (!user) {
      return jsonResponse({ error: 'Invalid token' }, 401, request);
    }

    return jsonResponse({ success: true, user }, 200, request);
  } catch (error) {
    console.error('Auth verification error:', error);
    return jsonResponse({ error: 'Authentication failed' }, 500, request);
  }
});

// Get user profile
router.get('/profile', async (request) => {
  try {
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    const supabase = createSupabaseClient(request.env);
    const user = await supabase.verifyJWT(token);

    if (!user) {
      return jsonResponse({ error: 'Invalid token' }, 401, request);
    }

    const profiles = await supabase.query('users', {
      where: { auth_id: user.id },
      limit: 1,
    });

    const profile = profiles[0];
    if (!profile) {
      return jsonResponse({ error: 'Profile not found' }, 404, request);
    }

    return jsonResponse({ success: true, profile }, 200, request);
  } catch (error) {
    console.error('Profile fetch error:', error);
    return jsonResponse({ error: 'Failed to fetch profile' }, 500, request);
  }
});

// Update user profile
router.put('/profile', async (request) => {
  try {
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    const supabase = createSupabaseClient(request.env);
    const user = await supabase.verifyJWT(token);

    if (!user) {
      return jsonResponse({ error: 'Invalid token' }, 401, request);
    }

    let rawUpdates;
    try {
      rawUpdates = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400, request);
    }

    if (!rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
      return jsonResponse({ error: 'Invalid profile update payload' }, 400, request);
    }

    // Whitelist mutable profile fields to prevent privilege/XP/coin tampering
    const safeUpdates = {};
    for (const field of ALLOWED_PROFILE_FIELDS) {
      if (Object.prototype.hasOwnProperty.call(rawUpdates, field)) {
        safeUpdates[field] = rawUpdates[field];
      }
    }

    if (Object.keys(safeUpdates).length === 0) {
      return jsonResponse({ error: 'No allowed profile fields provided' }, 400, request);
    }

    const updatedProfile = await supabase.update(
      'users',
      {
        ...safeUpdates,
        last_active: new Date().toISOString(),
      },
      { auth_id: user.id }
    );

    if (!updatedProfile.length) {
      return jsonResponse({ error: 'Profile not found' }, 404, request);
    }

    return jsonResponse({ success: true, profile: updatedProfile[0] }, 200, request);
  } catch (error) {
    console.error('Profile update error:', error);
    return jsonResponse({ error: 'Failed to update profile' }, 500, request);
  }
});

export const authRoutes = router.handle;
