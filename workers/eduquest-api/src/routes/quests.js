// Quest routes for Cloudflare Workers
import { Router } from 'itty-router';
import { createSupabaseClient, extractBearerToken } from '../utils/supabase.js';
import { getCORSHeaders } from '../middleware/cors.js';

const router = Router({ base: '/quests' });

const ALLOWED_QUEST_FIELDS = [
  'title',
  'description',
  'source_type',
  'source_content',
  'levels',
  'category',
  'difficulty',
  'tags',
  'is_public',
];

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...getCORSHeaders(request, request.env),
    },
  });
}

function pickAllowedQuestFields(payload) {
  const sanitized = {};
  for (const field of ALLOWED_QUEST_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      sanitized[field] = payload[field];
    }
  }
  return sanitized;
}

// Get all quests for user
router.get('/', async (request) => {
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

    const quests = await supabase.query('quests', {
      where: { creator_id: user.id },
      order: 'created_at.desc',
    });

    return jsonResponse({ success: true, quests }, 200, request);
  } catch (error) {
    console.error('Quests fetch error:', error);
    return jsonResponse({ error: 'Failed to fetch quests' }, 500, request);
  }
});

// Get public quests
router.get('/public', async (request) => {
  try {
    const supabase = createSupabaseClient(request.env);
    const quests = await supabase.query('quests', {
      where: { is_public: true },
      order: 'created_at.desc',
      limit: 50,
    });

    return jsonResponse({ success: true, quests }, 200, request);
  } catch (error) {
    console.error('Public quests fetch error:', error);
    return jsonResponse({ error: 'Failed to fetch public quests' }, 500, request);
  }
});

// Get specific quest (requires ownership if not public)
router.get('/:id', async (request) => {
  try {
    const { id } = request.params;
    const supabase = createSupabaseClient(request.env);

    const quests = await supabase.query('quests', {
      where: { id },
      limit: 1,
    });

    const quest = quests[0];
    if (!quest) {
      return jsonResponse({ error: 'Quest not found' }, 404, request);
    }

    if (!quest.is_public) {
      const token = extractBearerToken(request);
      if (!token) {
        return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
      }
      const user = await supabase.verifyJWT(token);
      if (!user) {
        return jsonResponse({ error: 'Invalid token' }, 401, request);
      }
      if (quest.creator_id !== user.id) {
        return jsonResponse({ error: 'Forbidden' }, 403, request);
      }
    }

    return jsonResponse({ success: true, quest }, 200, request);
  } catch (error) {
    console.error('Quest fetch error:', error);
    return jsonResponse({ error: 'Failed to fetch quest' }, 500, request);
  }
});

// Create new quest
router.post('/', async (request) => {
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

    let questData;
    try {
      questData = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400, request);
    }

    if (!questData || typeof questData !== 'object' || Array.isArray(questData)) {
      return jsonResponse({ error: 'Invalid quest payload' }, 400, request);
    }

    const safeQuest = pickAllowedQuestFields(questData);
    if (typeof safeQuest.title !== 'string' || !safeQuest.title.trim()) {
      return jsonResponse({ error: 'Quest title is required' }, 400, request);
    }

    const newQuest = await supabase.insert('quests', {
      ...safeQuest,
      title: safeQuest.title.trim(),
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

// Update quest
router.put('/:id', async (request) => {
  try {
    const { id } = request.params;
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    const supabase = createSupabaseClient(request.env);
    const user = await supabase.verifyJWT(token);

    if (!user) {
      return jsonResponse({ error: 'Invalid token' }, 401, request);
    }

    let updates;
    try {
      updates = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400, request);
    }

    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
      return jsonResponse({ error: 'Invalid update payload' }, 400, request);
    }

    const safeUpdates = pickAllowedQuestFields(updates);
    if (Object.keys(safeUpdates).length === 0) {
      return jsonResponse({ error: 'No allowed quest fields provided' }, 400, request);
    }

    const updatedQuest = await supabase.update(
      'quests',
      {
        ...safeUpdates,
        updated_at: new Date().toISOString(),
      },
      {
        id,
        creator_id: user.id,
      }
    );

    if (!updatedQuest.length) {
      return jsonResponse({ error: 'Quest not found or unauthorized' }, 404, request);
    }

    return jsonResponse({ success: true, quest: updatedQuest[0] }, 200, request);
  } catch (error) {
    console.error('Quest update error:', error);
    return jsonResponse({ error: 'Failed to update quest' }, 500, request);
  }
});

// Delete quest
router.delete('/:id', async (request) => {
  try {
    const { id } = request.params;
    const token = extractBearerToken(request);
    if (!token) {
      return jsonResponse({ error: 'Missing or invalid authorization header' }, 401, request);
    }

    const supabase = createSupabaseClient(request.env);
    const user = await supabase.verifyJWT(token);

    if (!user) {
      return jsonResponse({ error: 'Invalid token' }, 401, request);
    }

    await supabase.delete('quests', {
      id,
      creator_id: user.id,
    });

    return jsonResponse({ success: true, message: 'Quest deleted successfully' }, 200, request);
  } catch (error) {
    console.error('Quest deletion error:', error);
    return jsonResponse({ error: 'Failed to delete quest' }, 500, request);
  }
});

export const questRoutes = router.handle;
