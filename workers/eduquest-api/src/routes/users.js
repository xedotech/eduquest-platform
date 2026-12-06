// User routes for Cloudflare Workers
import { Router } from 'itty-router';
import { createSupabaseClient, extractBearerToken } from '../utils/supabase.js';
import { getCORSHeaders } from '../middleware/cors.js';

const router = Router({ base: '/users' });

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...getCORSHeaders(request, request.env),
    },
  });
}

// Get user statistics
router.get('/stats', async (request) => {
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

    const userQuests = await supabase.query('quests', {
      where: { creator_id: profile.id },
    });

    const questProgress = await supabase.query('user_progress', {
      where: { user_id: profile.id },
    });

    const completedQuests = questProgress.filter((p) => p.completed).length;
    const totalQuests = questProgress.length;
    const averageScore = totalQuests > 0
      ? questProgress.reduce((sum, p) => sum + p.score, 0) / totalQuests
      : 0;

    const stats = {
      profile: {
        level: profile.level,
        xp: profile.xp,
        coins: profile.coins,
        department: profile.department,
      },
      quests: {
        created: userQuests.length,
        completed: completedQuests,
        total_attempted: totalQuests,
        average_score: Math.round(averageScore),
      },
      achievements: {
        badges: [],
        milestones: [],
      },
    };

    return jsonResponse({ success: true, stats }, 200, request);
  } catch (error) {
    console.error('User stats error:', error);
    return jsonResponse({ error: 'Failed to fetch user statistics' }, 500, request);
  }
});

// Add XP and coins to user
router.post('/rewards', async (request) => {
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

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400, request);
    }

    const { xp = 0, coins = 0, reason = 'Quest completion' } = body || {};
    if (
      typeof xp !== 'number' || !Number.isFinite(xp) || xp < 0 || xp > 10000 ||
      typeof coins !== 'number' || !Number.isFinite(coins) || coins < 0 || coins > 10000
    ) {
      return jsonResponse({ error: 'Invalid xp or coins reward value' }, 400, request);
    }

    const profiles = await supabase.query('users', {
      where: { auth_id: user.id },
      limit: 1,
    });

    const profile = profiles[0];
    if (!profile) {
      return jsonResponse({ error: 'Profile not found' }, 404, request);
    }

    const newXp = profile.xp + xp;
    const newCoins = profile.coins + coins;
    const newLevel = Math.floor(newXp / 100) + 1;
    const leveledUp = newLevel > profile.level;

    const updatedProfile = await supabase.update(
      'users',
      {
        xp: newXp,
        coins: newCoins,
        level: Math.max(profile.level, newLevel),
        last_active: new Date().toISOString(),
      },
      { auth_id: user.id }
    );

    return jsonResponse({
      success: true,
      rewards: {
        xp_gained: xp,
        coins_gained: coins,
        leveled_up: leveledUp,
        new_level: newLevel,
        reason: typeof reason === 'string' ? reason.slice(0, 120) : 'Quest completion',
      },
      profile: updatedProfile[0],
    }, 200, request);
  } catch (error) {
    console.error('Rewards error:', error);
    return jsonResponse({ error: 'Failed to add rewards' }, 500, request);
  }
});

// Get leaderboard
router.get('/leaderboard', async (request) => {
  try {
    const url = new URL(request.url);
    const type = url.searchParams.get('type') || 'global';
    const department = url.searchParams.get('department');

    const supabase = createSupabaseClient(request.env);

    const whereClause = {};
    if (type === 'department' && department) {
      whereClause.department = department;
    }

    const users = await supabase.query('users', {
      select: 'id,display_name,avatar_url,level,xp,coins,department',
      where: Object.keys(whereClause).length ? whereClause : undefined,
      order: 'xp.desc',
      limit: 50,
    });

    const leaderboard = users.map((u, index) => ({
      ...u,
      rank: index + 1,
    }));

    return jsonResponse({
      success: true,
      leaderboard,
      type,
      department,
    }, 200, request);
  } catch (error) {
    console.error('Leaderboard error:', error);
    return jsonResponse({ error: 'Failed to fetch leaderboard' }, 500, request);
  }
});

export const userRoutes = router.handle;
