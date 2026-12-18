const express = require('express');
let bcrypt;
try {
  bcrypt = require('bcrypt');
} catch {
  bcrypt = require('bcryptjs');
}
const prisma = require('../lib/prisma');
const { requireAuth, requireAdmin, isAdminUser } = require('../lib/auth');
const { serializeCorrectOption } = require('../lib/scoring');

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

// Create a new user account
router.post('/users', async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const rawEmail = String(req.body?.email || '').trim().toLowerCase();
    const email = rawEmail || null;
    const password = String(req.body?.password || '').trim();

    if (!username || username.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }
    if (!/^\d{6}$/.test(password)) {
      return res.status(400).json({ error: 'Passcode must be exactly 6 digits (0-9).' });
    }

    const existing = await prisma.user.findFirst({
      where: email ? { OR: [{ username }, { email }] } : { username },
    });
    if (existing) {
      return res.status(409).json({
        error:
          email && existing.email === email
            ? 'An account with this email already exists.'
            : 'This username already exists.',
      });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { username, email, password_hash },
      select: { id: true, username: true, email: true, created_at: true },
    });

    res.status(201).json({ user: { ...user, isAdmin: isAdminUser(user) } });
  } catch (err) {
    console.error('Admin create user error:', err);
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

// Update user details and/or reset 6-digit passcode
router.patch('/users/:id', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const data = {};

    if (req.body?.username !== undefined) {
      const nextUsername = String(req.body.username || '').trim();
      if (!nextUsername || nextUsername.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters.' });
      }
      if (isAdminUser(existing) && nextUsername.toLowerCase() !== existing.username.toLowerCase()) {
        return res.status(400).json({
          error: 'Cannot rename the active admin account here (use ADMIN_USERNAME env var).',
        });
      }
      data.username = nextUsername;
    }

    if (req.body?.email !== undefined) {
      const rawEmail = String(req.body.email || '').trim().toLowerCase();
      data.email = rawEmail || null;
    }

    if (req.body?.password !== undefined && String(req.body.password).trim() !== '') {
      const nextPasscode = String(req.body.password).trim();
      if (!/^\d{6}$/.test(nextPasscode)) {
        return res.status(400).json({ error: 'New passcode must be exactly 6 digits (0-9).' });
      }
      data.password_hash = await bcrypt.hash(nextPasscode, 10);
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No changes provided.' });
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: { id: true, username: true, email: true, created_at: true },
    });

    res.json({ user: { ...updated, isAdmin: isAdminUser(updated) } });
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Username or email is already in use.' });
    }
    console.error('Admin update user error:', err);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

// Delete a user (and cascade delete their attempts & tracker)
router.delete('/users/:id', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    if (userId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete the currently signed-in admin account.' });
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (isAdminUser(existing)) {
      return res.status(400).json({ error: 'Cannot delete the admin account.' });
    }

    await prisma.user.delete({ where: { id: userId } });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Failed to delete user.' });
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

// Edit any attempt's metadata / scores / completion status
router.patch('/attempts/:id', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const existing = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!existing) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    const body = req.body || {};
    const data = {};

    const numFields = [
      'total_score',
      'max_score',
      'accuracy_percentage',
      'positive_marks',
      'negative_marks',
    ];
    for (const field of numFields) {
      if (body[field] !== undefined && Number.isFinite(Number(body[field]))) {
        data[field] = Number(body[field]);
      }
    }

    const intFields = [
      'total_time_seconds',
      'correct_count',
      'incorrect_count',
      'skipped_count',
    ];
    for (const field of intFields) {
      if (body[field] !== undefined && Number.isFinite(Number(body[field]))) {
        data[field] = Math.max(0, Math.round(Number(body[field])));
      }
    }

    if (body.mode === 'exam' || body.mode === 'practice') {
      data.mode = body.mode;
    }

    if (body.subject_filter !== undefined) {
      data.subject_filter = String(body.subject_filter || '').trim() || null;
    }

    if (body.status === 'active') {
      data.completed_at = null;
    } else if (body.status === 'completed' && !existing.completed_at) {
      data.completed_at = new Date();
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No valid fields provided to update.' });
    }

    const updated = await prisma.attempt.update({
      where: { id: attemptId },
      data,
      include: {
        user: { select: { id: true, username: true, email: true } },
        quiz: { select: { id: true, title: true } },
        _count: { select: { responses: true } },
      },
    });

    res.json({ attempt: updated });
  } catch (err) {
    console.error('Admin update attempt error:', err);
    res.status(500).json({ error: 'Failed to update attempt.' });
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

// Overwrite/update any user's FSO tracker state JSON
router.put('/trackers/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    const rawData = req.body?.data;
    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      return res.status(400).json({ error: 'Tracker data must be a valid JSON object.' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, email: true, created_at: true },
    });
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const saved = await prisma.fsoTrackerState.upsert({
      where: { user_id: userId },
      update: { data: rawData },
      create: { user_id: userId, data: rawData },
    });

    res.json({
      tracker: {
        id: saved.id,
        user,
        updated_at: saved.updated_at,
        summary: summarizeTrackerState(saved.data),
        data: saved.data,
      },
    });
  } catch (err) {
    console.error('Admin update tracker error:', err);
    res.status(500).json({ error: 'Failed to update tracker state.' });
  }
});

// Delete/reset any user's FSO tracker state
router.delete('/trackers/:userId', async (req, res) => {
  try {
    const userId = Number(req.params.userId);
    await prisma.fsoTrackerState.deleteMany({ where: { user_id: userId } });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete tracker error:', err);
    res.status(500).json({ error: 'Failed to delete tracker state.' });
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

// Update quiz metadata / marking scheme
router.patch('/quizzes/:id', async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    const existing = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!existing) {
      return res.status(404).json({ error: 'Quiz not found.' });
    }

    const body = req.body || {};
    const data = {};

    if (body.title !== undefined) {
      const title = String(body.title || '').trim();
      if (!title) return res.status(400).json({ error: 'Quiz title cannot be empty.' });
      data.title = title;
    }
    if (body.description !== undefined) {
      data.description = String(body.description || '').trim();
    }
    if (body.positive_marks !== undefined && Number.isFinite(Number(body.positive_marks))) {
      data.positive_marks = Number(body.positive_marks);
    }
    if (body.negative_marks !== undefined && Number.isFinite(Number(body.negative_marks))) {
      data.negative_marks = Number(body.negative_marks);
    }
    if (body.default_time_limit !== undefined) {
      const val = body.default_time_limit === '' || body.default_time_limit === null
        ? null
        : Math.max(0, Math.round(Number(body.default_time_limit)));
      data.default_time_limit = val && val > 0 ? val : null;
    }

    const updated = await prisma.quiz.update({
      where: { id: quizId },
      data,
      include: { _count: { select: { questions: true, attempts: true } } },
    });

    res.json({
      quiz: {
        ...updated,
        question_count: updated._count.questions,
        attempt_count: updated._count.attempts,
      },
    });
  } catch (err) {
    console.error('Admin update quiz error:', err);
    res.status(500).json({ error: 'Failed to update quiz.' });
  }
});

// Delete a quiz (cascades to its questions and attempts)
router.delete('/quizzes/:id', async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    await prisma.quiz.delete({ where: { id: quizId } });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete quiz error:', err);
    res.status(500).json({ error: 'Failed to delete quiz.' });
  }
});

// Get all errata / question error reports submitted by all users
router.get('/errata', async (req, res) => {
  try {
    const trackers = await prisma.fsoTrackerState.findMany({
      include: {
        user: { select: { id: true, username: true, email: true } },
      },
    });

    const reports = [];
    for (const t of trackers) {
      const list = Array.isArray(t.data?.extras?.errataReports)
        ? t.data.extras.errataReports
        : [];
      for (const r of list) {
        reports.push({
          ...r,
          reporter_user_id: t.user.id,
          reporter_username: t.user.username,
        });
      }
    }

    // Open reports first, then newest first
    reports.sort((a, b) => {
      const rank = (s) => (s === 'open' ? 0 : 1);
      if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
      return new Date(b.created_at) - new Date(a.created_at);
    });

    res.json({ reports });
  } catch (err) {
    console.error('Admin errata list error:', err);
    res.status(500).json({ error: 'Failed to load errata reports.' });
  }
});

// Update errata report status / admin note
router.patch('/errata/:reportId', async (req, res) => {
  try {
    const { reportId } = req.params;
    const { reporterUserId, status, adminNote } = req.body || {};
    const targetUserId = Number(reporterUserId);
    if (!Number.isFinite(targetUserId)) {
      return res.status(400).json({ error: 'reporterUserId is required.' });
    }

    const record = await prisma.fsoTrackerState.findUnique({
      where: { user_id: targetUserId },
    });
    if (!record || !Array.isArray(record.data?.extras?.errataReports)) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    let found = false;
    const nextReports = record.data.extras.errataReports.map((r) => {
      if (r.id !== reportId) return r;
      found = true;
      const nextStatus =
        status && ['open', 'resolved', 'dismissed'].includes(status) ? status : r.status;
      return {
        ...r,
        status: nextStatus,
        admin_note: adminNote !== undefined ? String(adminNote).trim().slice(0, 500) : r.admin_note,
        resolved_at: nextStatus === 'open' ? null : new Date().toISOString(),
      };
    });

    if (!found) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    await prisma.fsoTrackerState.update({
      where: { user_id: targetUserId },
      data: {
        data: {
          ...record.data,
          extras: { ...record.data.extras, errataReports: nextReports },
        },
      },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Admin update errata error:', err);
    res.status(500).json({ error: 'Failed to update errata report.' });
  }
});

// Delete an errata report
router.delete('/errata/:reportId', async (req, res) => {
  try {
    const { reportId } = req.params;
    const targetUserId = Number(req.query.reporterUserId || req.body?.reporterUserId);
    if (!Number.isFinite(targetUserId)) {
      return res.status(400).json({ error: 'reporterUserId is required.' });
    }

    const record = await prisma.fsoTrackerState.findUnique({
      where: { user_id: targetUserId },
    });
    if (!record || !Array.isArray(record.data?.extras?.errataReports)) {
      return res.status(404).json({ error: 'Report not found.' });
    }

    const nextReports = record.data.extras.errataReports.filter((r) => r.id !== reportId);
    await prisma.fsoTrackerState.update({
      where: { user_id: targetUserId },
      data: {
        data: {
          ...record.data,
          extras: { ...record.data.extras, errataReports: nextReports },
        },
      },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete errata error:', err);
    res.status(500).json({ error: 'Failed to delete errata report.' });
  }
});

// Fetch a single question for quick admin editing
router.get('/questions/:id', async (req, res) => {
  try {
    const q = await prisma.question.findUnique({ where: { id: Number(req.params.id) } });
    if (!q) return res.status(404).json({ error: 'Question not found.' });
    res.json({ question: q });
  } catch (err) {
    console.error('Admin get question error:', err);
    res.status(500).json({ error: 'Failed to fetch question.' });
  }
});

// Edit a single question's text, options, answer key, or explanation
router.patch('/questions/:id', async (req, res) => {
  try {
    const qId = Number(req.params.id);
    const body = req.body || {};
    const data = {};

    if (body.question_text !== undefined) data.question_text = String(body.question_text).trim();
    if (body.explanation !== undefined) data.explanation = String(body.explanation).trim();
    if (body.subject !== undefined) data.subject = String(body.subject).trim() || 'General';
    if (body.topic !== undefined) data.topic = String(body.topic).trim() || 'General';
    if (Array.isArray(body.options) && body.options.length >= 2) {
      data.options = body.options.map((o) => String(o));
    }
    if (body.correct_option !== undefined) {
      data.correct_option = serializeCorrectOption(body.correct_option);
    }

    const updated = await prisma.question.update({ where: { id: qId }, data });
    res.json({ question: updated });
  } catch (err) {
    console.error('Admin update question error:', err);
    res.status(500).json({ error: 'Failed to update question.' });
  }
});

module.exports = router;
