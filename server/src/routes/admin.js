const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth, requireAdmin, isAdminUser } = require('../lib/auth');

const router = express.Router();
router.use(requireAuth, requireAdmin);

function summarizeTrackerState(data) {
  if (!data || typeof data !== 'object') {
    return {
      trackedTopics: 0,
      completedTopics: 0,
      chaptersCount: 0,
      currentAffairsCount: 0,
      examDate: '',
      personalName: '',
    };
  }

  const progress = data.progress && typeof data.progress === 'object' ? data.progress : {};
  const progressEntries = Object.values(progress);
  const completedTopics = progressEntries.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    return entry.status === 'completed' || entry.status === 'done' || entry.completed === true;
  }).length;

  const chapters = data.chapters && typeof data.chapters === 'object' ? data.chapters : {};
  let chaptersCount = 0;
  for (const val of Object.values(chapters)) {
    if (Array.isArray(val)) chaptersCount += val.length;
    else if (val && typeof val === 'object') chaptersCount += Object.keys(val).length;
  }

  const currentAffairsCount = Array.isArray(data.currentAffairs) ? data.currentAffairs.length : 0;
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};

  return {
    trackedTopics: progressEntries.length,
    completedTopics,
    chaptersCount,
    currentAffairsCount,
    examDate: settings.examDate || '',
    personalName: settings.personalName || '',
  };
}

// High-level overview + all user summaries
router.get('/overview', async (req, res) => {
  try {
    const [
      users,
      quizzesCount,
      questionsCount,
      responsesCount,
      allAttempts,
      allTrackers,
    ] = await Promise.all([
      prisma.user.findMany({
        orderBy: { created_at: 'desc' },
        select: { id: true, username: true, email: true, created_at: true },
      }),
      prisma.quiz.count(),
      prisma.question.count(),
      prisma.attemptResponse.count(),
      prisma.attempt.findMany({
        orderBy: { started_at: 'desc' },
        select: {
          id: true,
          user_id: true,
          completed_at: true,
          total_score: true,
          max_score: true,
          accuracy_percentage: true,
          total_time_seconds: true,
          correct_count: true,
          incorrect_count: true,
          skipped_count: true,
          started_at: true,
        },
      }),
      prisma.fsoTrackerState.findMany({
        select: { user_id: true, updated_at: true, data: true },
      }),
    ]);

    const trackerByUser = new Map();
    for (const t of allTrackers) {
      trackerByUser.set(t.user_id, {
        updated_at: t.updated_at,
        ...summarizeTrackerState(t.data),
      });
    }

    const statsByUser = new Map();
    let completedAttemptsCount = 0;
    let activeAttemptsCount = 0;

    for (const att of allAttempts) {
      if (att.completed_at) completedAttemptsCount += 1;
      else activeAttemptsCount += 1;

      if (!statsByUser.has(att.user_id)) {
        statsByUser.set(att.user_id, {
          totalAttempts: 0,
          completedAttempts: 0,
          activeAttempts: 0,
          accuracySum: 0,
          totalTimeSeconds: 0,
          totalCorrect: 0,
          totalIncorrect: 0,
          totalSkipped: 0,
          lastActiveAt: att.completed_at || att.started_at,
        });
      }
      const s = statsByUser.get(att.user_id);
      s.totalAttempts += 1;
      s.totalTimeSeconds += att.total_time_seconds || 0;
      s.totalCorrect += att.correct_count || 0;
      s.totalIncorrect += att.incorrect_count || 0;
      s.totalSkipped += att.skipped_count || 0;
      if (att.completed_at) {
        s.completedAttempts += 1;
        s.accuracySum += Number(att.accuracy_percentage || 0);
      } else {
        s.activeAttempts += 1;
      }
      const attDate = att.completed_at || att.started_at;
      if (new Date(attDate) > new Date(s.lastActiveAt)) {
        s.lastActiveAt = attDate;
      }
    }

    const userRows = users.map((u) => {
      const s = statsByUser.get(u.id) || {
        totalAttempts: 0,
        completedAttempts: 0,
        activeAttempts: 0,
        accuracySum: 0,
        totalTimeSeconds: 0,
        totalCorrect: 0,
        totalIncorrect: 0,
        totalSkipped: 0,
        lastActiveAt: null,
      };
      const tracker = trackerByUser.get(u.id) || null;
      return {
        ...u,
        isAdmin: isAdminUser(u),
        totalAttempts: s.totalAttempts,
        completedAttempts: s.completedAttempts,
        activeAttempts: s.activeAttempts,
        avgAccuracy:
          s.completedAttempts > 0
            ? Number((s.accuracySum / s.completedAttempts).toFixed(1))
            : null,
        totalTimeSeconds: s.totalTimeSeconds,
        totalCorrect: s.totalCorrect,
        totalIncorrect: s.totalIncorrect,
        totalSkipped: s.totalSkipped,
        lastActiveAt: s.lastActiveAt || tracker?.updated_at || u.created_at,
        tracker,
      };
    });

    res.json({
      summary: {
        totalUsers: users.length,
        totalQuizzes: quizzesCount,
        totalQuestions: questionsCount,
        totalAttempts: allAttempts.length,
        completedAttempts: completedAttemptsCount,
        activeAttempts: activeAttemptsCount,
        totalResponses: responsesCount,
        totalTrackers: allTrackers.length,
      },
      users: userRows,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

// All attempts across every user
router.get('/attempts', async (req, res) => {
  try {
    const { userId, quizId, status } = req.query;
    const where = {};
    if (userId && userId !== 'ALL') where.user_id = Number(userId);
    if (quizId && quizId !== 'ALL') where.quiz_id = Number(quizId);
    if (status === 'active') where.completed_at = null;
    if (status === 'completed') where.completed_at = { not: null };

    const attempts = await prisma.attempt.findMany({
      where,
      orderBy: { started_at: 'desc' },
      take: 500,
      include: {
        user: { select: { id: true, username: true, email: true } },
        quiz: { select: { id: true, title: true } },
        _count: { select: { responses: true } },
      },
    });

    res.json({ attempts });
  } catch (err) {
    console.error('Admin attempts error:', err);
    res.status(500).json({ error: 'Failed to load all attempts.' });
  }
});

// All FSO tracker states across every user
router.get('/trackers', async (req, res) => {
  try {
    const trackers = await prisma.fsoTrackerState.findMany({
      orderBy: { updated_at: 'desc' },
      include: {
        user: { select: { id: true, username: true, email: true, created_at: true } },
      },
    });

    res.json({
      trackers: trackers.map((t) => ({
        id: t.id,
        user: t.user,
        updated_at: t.updated_at,
        summary: summarizeTrackerState(t.data),
        data: t.data,
      })),
    });
  } catch (err) {
    console.error('Admin trackers error:', err);
    res.status(500).json({ error: 'Failed to load FSO tracker records.' });
  }
});

// All quizzes (including [Drill] quizzes) with total attempts across users
router.get('/quizzes', async (req, res) => {
  try {
    const quizzes = await prisma.quiz.findMany({
      orderBy: { created_at: 'desc' },
      include: {
        _count: { select: { questions: true, attempts: true } },
      },
    });

    res.json({
      quizzes: quizzes.map((q) => ({
        ...q,
        question_count: q._count.questions,
        attempt_count: q._count.attempts,
      })),
    });
  } catch (err) {
    console.error('Admin quizzes error:', err);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

module.exports = router;
