// Content processing routes for Cloudflare Workers
import { Router } from 'itty-router';
import { createSupabaseClient, extractBearerToken } from '../utils/supabase.js';
import { getCORSHeaders } from '../middleware/cors.js';

const router = Router({ base: '/content' });
const ALLOWED_SOURCE_TYPES = new Set(['pdf', 'image', 'text', 'url']);

function jsonResponse(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...getCORSHeaders(request, request.env),
    },
  });
}

// Process uploaded content and generate quest
router.post('/process', async (request) => {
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

    const { content, type, title, category = 'General' } = body || {};

    if (
      typeof content !== 'string' || !content.trim() ||
      typeof title !== 'string' || !title.trim() ||
      typeof type !== 'string' || !ALLOWED_SOURCE_TYPES.has(type)
    ) {
      return jsonResponse({ error: 'Missing or invalid fields: content, type, title' }, 400, request);
    }

    const safeCategory = typeof category === 'string' && category.trim() ? category.trim() : 'General';
    const quest = await generateQuestFromContent(content, title.trim(), safeCategory);

    const newQuest = await supabase.insert('quests', {
      title: quest.title,
      description: quest.description,
      creator_id: user.id,
      source_type: type,
      source_content: {
        original_text: content,
        processed_at: new Date().toISOString(),
      },
      levels: quest.levels,
      category: quest.category,
      difficulty: quest.difficulty,
      tags: quest.tags,
      is_public: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      stats: {
        completions: 0,
        average_score: 0,
        likes: 0,
      },
    });

    return jsonResponse({
      success: true,
      quest: newQuest[0],
      message: 'Quest generated successfully!',
    }, 201, request);
  } catch (error) {
    console.error('Content processing error:', error);
    return jsonResponse({ error: 'Failed to process content' }, 500, request);
  }
});

// OCR processing endpoint (placeholder for future implementation)
router.post('/ocr', async (request) => {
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

    return jsonResponse({
      success: true,
      text: 'OCR processing will be implemented in the next phase',
      confidence: 0.95,
    }, 200, request);
  } catch (error) {
    console.error('OCR processing error:', error);
    return jsonResponse({ error: 'Failed to process OCR' }, 500, request);
  }
});

// Generate quest from content
async function generateQuestFromContent(content, title, category) {
  const words = content.split(/\s+/);
  const sentences = content.split(/[.!?]+/).filter((s) => s.trim().length > 0);

  let difficulty = 'beginner';
  if (words.length > 500) difficulty = 'intermediate';
  if (words.length > 1000) difficulty = 'advanced';

  const keyWords = extractKeywords(content);
  const levels = generateLevels(content, sentences, keyWords);

  return {
    title,
    description: `A quest generated from your ${category.toLowerCase()} content. Master the concepts through interactive challenges!`,
    category,
    difficulty,
    tags: keyWords.slice(0, 5),
    levels,
  };
}

function extractKeywords(text) {
  const commonWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
    'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those',
  ]);

  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 3 && !commonWords.has(word));

  const wordCount = {};
  words.forEach((word) => {
    wordCount[word] = (wordCount[word] || 0) + 1;
  });

  return Object.entries(wordCount)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10)
    .map(([word]) => word);
}

function generateLevels(content, sentences, keywords) {
  const levels = [];
  const maxLevels = Math.min(5, Math.max(3, Math.floor(sentences.length / 3)));

  for (let i = 0; i < maxLevels; i++) {
    const levelSentences = sentences.slice(
      Math.floor((i * sentences.length) / maxLevels),
      Math.floor(((i + 1) * sentences.length) / maxLevels)
    );

    levels.push({
      id: `level_${i + 1}`,
      title: `Level ${i + 1}: ${keywords[i] || 'Concepts'}`,
      content: levelSentences.join('. ') + '.',
      quizzes: generateQuizzes(levelSentences, keywords),
      challenges: generateChallenges(levelSentences, keywords),
      xp_reward: 20 + i * 10,
      coin_reward: 5 + i * 2,
    });
  }

  return levels;
}

function generateQuizzes(sentences, keywords) {
  const quizzes = [];

  for (let i = 0; i < Math.min(3, sentences.length); i++) {
    const sentence = sentences[i];
    if (!sentence || sentence.trim().length < 10) continue;

    const words = sentence.split(' ');
    if (words.length < 5) continue;

    const blankIndex = Math.floor(words.length / 2);
    const correctAnswer = words[blankIndex];
    const questionText = words.map((word, idx) => (idx === blankIndex ? '______' : word)).join(' ');

    const wrongOptions = keywords
      .filter((k) => k !== correctAnswer.toLowerCase())
      .slice(0, 3);

    if (wrongOptions.length >= 2) {
      const options = [correctAnswer, ...wrongOptions].sort(() => Math.random() - 0.5);

      quizzes.push({
        question: `Fill in the blank: ${questionText}`,
        options,
        correct_answer: options.indexOf(correctAnswer),
        explanation: `The correct answer is "${correctAnswer}" based on the context.`,
      });
    }
  }

  return quizzes;
}

function generateChallenges(sentences, keywords) {
  const challenges = [];

  if (sentences.length > 0) {
    challenges.push({
      type: 'text',
      prompt: 'Explain the main concept from this section in your own words (minimum 50 words).',
      solution: `Key concepts should include: ${keywords.slice(0, 3).join(', ')}`,
    });
  }

  if (keywords.length >= 3) {
    challenges.push({
      type: 'multiple_choice',
      prompt: 'Which of these terms is most relevant to the content you just studied?',
      solution: keywords[0],
    });
  }

  return challenges;
}

export const contentRoutes = router.handle;
