const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../lib/auth');

const router = express.Router();
router.use(requireAuth);

const UNIT_SUBJECT_MATCHERS = {
  reasoning: (subj) => /reasoning|રિઝનીંગ|તાર્કિક/i.test(subj),
  'quantitative-aptitude': (subj) => /maths|mathematics|ગણિત/i.test(subj),
  constitution: (subj) => /polity|બંધારણ/i.test(subj),
  comprehension: (subj) => /gujarati|english|ગુજરાતી|અંગ્રેજી/i.test(subj),
  'food-laws': (subj) => /એકમ\s*1\b|ખાદ્ય કાયદા/i.test(subj),
  'basic-food-science': (subj) => /એકમ\s*2\b|મૂળભૂત ખાદ્ય/i.test(subj),
  'food-microbiology-biotechnology': (subj) => /એકમ\s*3\b|સૂક્ષ્મજીવ/i.test(subj),
  'food-nutrition': (subj) => /એકમ\s*4\b|ખોરાક અને પોષણ/i.test(subj),
  'food-preservation-packaging-storage': (subj) => /એકમ\s*5\b|સંરક્ષણ/i.test(subj),
  'agricultural-science': (subj) => /એકમ\s*6\b|કૃષિ/i.test(subj),
  'food-safety-quality': (subj) => /એકમ\s*7\b|ખાદ્ય સલામતી/i.test(subj),
  'animal-product-processing': (subj) => /એકમ\s*8\b|પ્રાણીજ/i.test(subj),
  'dairy-science': (subj) => /એકમ\s*9\b|ડેરી/i.test(subj),
  'food-processing': (subj) => /એકમ\s*10\b|પ્રોસેસિંગ/i.test(subj),
};

function defaultTrackerState(username = '') {
  return {
    schemaVersion: 2,
    progress: {},
    chapters: {},
    currentAffairs: [],
    settings: {
      personalName: username,
      namePrompted: Boolean(username),
      examDate: '',
      completionDate: '',
      dashboardCards: null,
    },
  };
}

function normalizeTrackerPayload(raw, fallbackUsername = '') {
  const payload = raw?.format === 'fso-tracker-backup' && raw?.data ? raw.data : raw;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid FSO Tracker JSON payload.');
  }

  const progress =
    payload.progress && typeof payload.progress === 'object' && !Array.isArray(payload.progress)
      ? payload.progress
      : {};
  const chapters =
    payload.chapters && typeof payload.chapters === 'object' && !Array.isArray(payload.chapters)
      ? payload.chapters
      : {};
  const currentAffairs = Array.isArray(payload.currentAffairs) ? payload.currentAffairs : [];
  const rawSettings =
    payload.settings && typeof payload.settings === 'object' ? payload.settings : {};

  return {
    schemaVersion: 2,
    progress,
    chapters,
    currentAffairs,
    settings: {
      personalName:
        typeof rawSettings.personalName === 'string'
          ? rawSettings.personalName.trim().slice(0, 50)
          : fallbackUsername,
      namePrompted:
        typeof rawSettings.namePrompted === 'boolean'
          ? rawSettings.namePrompted
          : true,
      examDate: typeof rawSettings.examDate === 'string' ? rawSettings.examDate : '',
      completionDate:
        typeof rawSettings.completionDate === 'string' ? rawSettings.completionDate : '',
      dashboardCards: Array.isArray(rawSettings.dashboardCards)
        ? rawSettings.dashboardCards
        : null,
    },
  };
}

// Short-lived cache for static quiz + 12k-row subject groupBy
const TRACKER_META_TTL_MS = 2 * 60 * 1000;
let trackerMetaCache = { data: null, expiresAt: 0 };

async function getTrackerQuizMeta() {
  const now = Date.now();
  if (trackerMetaCache.data && now < trackerMetaCache.expiresAt) {
    return trackerMetaCache.data;
  }
  const [quizzes, subjectGroups] = await Promise.all([
    prisma.quiz.findMany({ select: { id: true, title: true } }),
    prisma.question.groupBy({ by: ['quiz_id', 'subject'], _count: { id: true } }),
  ]);
  const data = { quizzes, subjectGroups };
  trackerMetaCache = { data, expiresAt: now + TRACKER_META_TTL_MS };
  return data;
}

router.get('/', async (req, res) => {
  try {
    const isLite = req.query.lite === '1' || req.query.lite === 'true';

    let record = await prisma.fsoTrackerState.findUnique({
      where: { user_id: req.user.id },
    });

    if (!record) {
      const initial = defaultTrackerState(req.user.username);
      record = await prisma.fsoTrackerState.create({
        data: { user_id: req.user.id, data: initial },
      });
    }

    if (isLite) {
      return res.json({
        state: record.data,
        updatedAt: record.updated_at,
      });
    }

    // Map FSO syllabus units to quizzes and user analytics
    const [{ quizzes, subjectGroups }, userResponses] = await Promise.all([
      getTrackerQuizMeta(),
      prisma.attemptResponse.findMany({
        where: {
          attempt: { user_id: req.user.id, completed_at: { not: null } },
          selected_option: { not: null },
        },
        select: {
          is_correct: true,
          time_spent_seconds: true,
          question: { select: { subject: true } },
        },
      }),
    ]);

    const quizTitleById = new Map(quizzes.map((q) => [q.id, q.title]));
    const linkedQuizzes = {};
    const unitAnalytics = {};

    for (const [unitId, matcher] of Object.entries(UNIT_SUBJECT_MATCHERS)) {
      const matches = subjectGroups
        .filter((g) => {
          const title = quizTitleById.get(g.quiz_id) || '';
          return !title.startsWith('[Drill]') && matcher(g.subject);
        })
        .map((g) => ({
          quizId: g.quiz_id,
          quizTitle: quizTitleById.get(g.quiz_id) || 'Quiz',
          subject: g.subject,
          questionCount: g._count.id,
        }))
        .sort((a, b) => b.questionCount - a.questionCount);

      linkedQuizzes[unitId] = matches;

      let attempted = 0;
      let correct = 0;
      let totalTime = 0;
      for (const r of userResponses) {
        if (matcher(r.question.subject || '')) {
          attempted += 1;
          if (r.is_correct) correct += 1;
          totalTime += r.time_spent_seconds || 0;
        }
      }

      unitAnalytics[unitId] = {
        attempted,
        correct,
        accuracy: attempted > 0 ? Number(((correct / attempted) * 100).toFixed(1)) : null,
        avgTimeSeconds: attempted > 0 ? Number((totalTime / attempted).toFixed(1)) : null,
      };
    }

    res.json({
      state: record.data,
      updatedAt: record.updated_at,
      linkedQuizzes,
      unitAnalytics,
    });
  } catch (err) {
    console.error('Get FSO Tracker error:', err);
    res.status(500).json({ error: 'Failed to load FSO Tracker state.' });
  }
});

router.put('/', async (req, res) => {
  try {
    const existing = await prisma.fsoTrackerState.findUnique({
      where: { user_id: req.user.id },
      select: { data: true },
    });
    const normalized = normalizeTrackerPayload(req.body, req.user.username);
    if (existing?.data?.extras) {
      normalized.extras = existing.data.extras;
    }
    const saved = await prisma.fsoTrackerState.upsert({
      where: { user_id: req.user.id },
      update: { data: normalized },
      create: { user_id: req.user.id, data: normalized },
    });
    res.json({ state: saved.data, updatedAt: saved.updated_at });
  } catch (err) {
    console.error('Save FSO Tracker error:', err);
    res.status(400).json({ error: err.message || 'Failed to save FSO Tracker.' });
  }
});

router.post('/import', async (req, res) => {
  try {
    const existing = await prisma.fsoTrackerState.findUnique({
      where: { user_id: req.user.id },
      select: { data: true },
    });
    const raw = req.body?.backup ?? req.body;
    const normalized = normalizeTrackerPayload(raw, req.user.username);
    if (existing?.data?.extras) {
      normalized.extras = existing.data.extras;
    }
    const saved = await prisma.fsoTrackerState.upsert({
      where: { user_id: req.user.id },
      update: { data: normalized },
      create: { user_id: req.user.id, data: normalized },
    });
    res.json({ state: saved.data, updatedAt: saved.updated_at });
  } catch (err) {
    console.error('Import FSO Tracker error:', err);
    res.status(400).json({ error: err.message || 'Invalid FSO Tracker backup.' });
  }
});

module.exports = router;
