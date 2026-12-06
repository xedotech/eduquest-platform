// EduQuest API - Cloudflare Workers
import { addCORSHeaders, getCORSHeaders, handleCORS } from './middleware/cors.js';
import { createSupabaseClient, extractBearerToken } from './utils/supabase.js';

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...getCORSHeaders(request, request.env),
    },
  });
}

// Simple router implementation
class SimpleRouter {
  constructor() {
    this.routes = [];
  }

  add(method, path, handler) {
    this.routes.push({ method, path, handler });
  }

  get(path, handler) {
    this.add('GET', path, handler);
  }

  post(path, handler) {
    this.add('POST', path, handler);
  }

  put(path, handler) {
    this.add('PUT', path, handler);
  }

  delete(path, handler) {
    this.add('DELETE', path, handler);
  }

  async handle(request) {
    const url = new URL(request.url);
    const method = request.method;
    const path = url.pathname;

    for (const route of this.routes) {
      if (route.method === method && this.matchPath(route.path, path)) {
        request.params = this.extractParams(route.path, path);
        return await route.handler(request);
      }
    }

    return jsonResponse(
      {
        error: 'Not Found',
        message: 'The requested endpoint does not exist',
      },
      404,
      request
    );
  }

  matchPath(routePath, requestPath) {
    const routeParts = routePath.split('/');
    const requestParts = requestPath.split('/');

    if (routeParts.length !== requestParts.length) {
      return false;
    }

    for (let i = 0; i < routeParts.length; i++) {
      if (routeParts[i].startsWith(':')) {
        continue;
      }
      if (routeParts[i] !== requestParts[i]) {
        return false;
      }
    }

    return true;
  }

  extractParams(routePath, requestPath) {
    const routeParts = routePath.split('/');
    const requestParts = requestPath.split('/');
    const params = {};

    for (let i = 0; i < routeParts.length; i++) {
      if (routeParts[i].startsWith(':')) {
        const paramName = routeParts[i].substring(1);
        params[paramName] = requestParts[i];
      }
    }

    return params;
  }
}

const router = new SimpleRouter();

// Health check endpoint
router.get('/health', (request) => {
  return jsonResponse(
    {
      status: 'healthy',
      message: 'EduQuest API is running on Cloudflare Workers',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    },
    200,
    request
  );
});

// Auth verification route (fails closed when unconfigured or invalid)
router.post('/auth/verify', async (request) => {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400, request);
    }

    const token = body?.token || extractBearerToken(request);
    if (typeof token !== 'string' || !token.trim()) {
      return jsonResponse({ error: 'No token provided' }, 400, request);
    }

    if (!request.env?.SUPABASE_URL || !request.env?.SUPABASE_ANON_KEY) {
      return jsonResponse({ error: 'Authentication service is not configured' }, 503, request);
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

// Public quests listing route
router.get('/quests', async (request) => {
  if (request.env?.SUPABASE_URL && request.env?.SUPABASE_ANON_KEY) {
    try {
      const supabase = createSupabaseClient(request.env);
      const quests = await supabase.query('quests', {
        where: { is_public: true },
        order: 'created_at.desc',
        limit: 50,
      });
      return jsonResponse({ success: true, quests }, 200, request);
    } catch (error) {
      console.error('Quests fetch error:', error);
      return jsonResponse({ error: 'Failed to fetch quests' }, 500, request);
    }
  }

  return jsonResponse(
    {
      success: true,
      quests: [],
      message: 'Quests endpoint (configure SUPABASE_URL and SUPABASE_ANON_KEY for persistence)',
    },
    200,
    request
  );
});

// Create quest route (requires valid bearer JWT when Supabase is configured)
router.post('/quests', async (request) => {
  try {
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    if (!request.env?.SUPABASE_URL || !request.env?.SUPABASE_ANON_KEY) {
      return jsonResponse({ error: 'Database service is not configured' }, 503, request);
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
      return jsonResponse({ error: 'Invalid JSON' }, 400, request);
    }

    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.title !== 'string' || !body.title.trim()) {
      return jsonResponse({ error: 'Missing or invalid quest title' }, 400, request);
    }

    const newQuest = await supabase.insert('quests', {
      title: body.title.trim(),
      description: typeof body.description === 'string' ? body.description : '',
      category: typeof body.category === 'string' ? body.category : 'General',
      difficulty: ['beginner', 'intermediate', 'advanced'].includes(body.difficulty) ? body.difficulty : 'beginner',
      is_public: Boolean(body.is_public),
      creator_id: user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    return jsonResponse({ success: true, quest: newQuest[0] }, 201, request);
  } catch (error) {
    console.error('Quest creation error:', error);
    return jsonResponse({ error: 'Failed to create quest' }, 500, request);
  }
});

// Content processing route
router.post('/content/process', async (request) => {
  try {
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    if (request.env?.SUPABASE_URL && request.env?.SUPABASE_ANON_KEY) {
      const supabase = createSupabaseClient(request.env);
      const user = await supabase.verifyJWT(token);
      if (!user) {
        return jsonResponse({ error: 'Invalid token' }, 401, request);
      }
    } else if (request.env?.ENVIRONMENT === 'production') {
      return jsonResponse({ error: 'Authentication service is not configured' }, 503, request);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON' }, 400, request);
    }

    const { content, title, category = 'General' } = body || {};

    if (typeof content !== 'string' || !content.trim() || typeof title !== 'string' || !title.trim()) {
      return jsonResponse({ error: 'Missing required fields: content, title' }, 400, request);
    }

    const safeCategory = typeof category === 'string' && category.trim() ? category.trim() : 'General';
    const quest = {
      id: 'quest-' + Date.now(),
      title: title.trim(),
      description: `A quest generated from your ${safeCategory.toLowerCase()} content.`,
      category: safeCategory,
      difficulty: 'beginner',
      levels: [
        {
          id: 'level_1',
          title: 'Level 1: Introduction',
          content: content.substring(0, 200) + (content.length > 200 ? '...' : ''),
          quizzes: [
            {
              question: 'What is the main topic of this content?',
              options: [title.trim(), 'Other topic', 'Random topic', 'Unknown'],
              correct_answer: 0,
              explanation: 'The main topic is clearly stated in the title.',
            },
          ],
          challenges: [
            {
              type: 'text',
              prompt: 'Summarize the main points in your own words.',
              solution: 'Key concepts from the content',
            },
          ],
          xp_reward: 20,
          coin_reward: 5,
        },
      ],
      created_at: new Date().toISOString(),
    };

    return jsonResponse(
      {
        success: true,
        quest,
        message: 'Quest generated successfully!',
      },
      201,
      request
    );
  } catch (error) {
    console.error('Content processing error:', error);
    return jsonResponse({ error: 'Failed to process content' }, 500, request);
  }
});

// Main fetch handler
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return handleCORS(request, env);
    }

    try {
      request.env = env;
      const response = await router.handle(request);
      return addCORSHeaders(response, request, env);
    } catch (error) {
      console.error('Worker error:', error);
      const errResp = new Response(
        JSON.stringify({
          error: 'Internal Server Error',
          message: 'An unexpected error occurred',
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
      return addCORSHeaders(errResp, request, env);
    }
  },
};
