const express = require('express');
const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../lib/auth');

const router = express.Router();
router.use(requireAuth);

function defaultTrackerData(username = '') {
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
    extras: {
      questionNotes: {},
      guessAttempts: {},
      errataReports: [],
    },
  };
}

async function getOrCreateTrackerRecord(user) {
  let record = await prisma.fsoTrackerState.findUnique({
    where: { user_id: user.id },
  });
  if (!record) {
    record = await prisma.fsoTrackerState.create({
      data: { user_id: user.id, data: defaultTrackerData(user.username) },
    });
  }
  return record;
}

function getExtras(data) {
  const raw = data && typeof data === 'object' && data.extras && typeof data.extras === 'object'
    ? data.extras
    : {};
  return {
    questionNotes:
      raw.questionNotes && typeof raw.questionNotes === 'object' && !Array.isArray(raw.questionNotes)
        ? raw.questionNotes
        : {},
    guessAttempts:
      raw.guessAttempts && typeof raw.guessAttempts === 'object' && !Array.isArray(raw.guessAttempts)
        ? raw.guessAttempts
        : {},
    errataReports: Array.isArray(raw.errataReports) ? raw.errataReports : [],
  };
}

async function saveExtras(user, updater) {
  const record = await getOrCreateTrackerRecord(user);
  const currentData = record.data && typeof record.data === 'object' ? record.data : defaultTrackerData(user.username);
  const extras = getExtras(currentData);
  const nextExtras = updater(extras) || extras;
  const nextData = { ...currentData, extras: nextExtras };
  await prisma.fsoTrackerState.update({
    where: { user_id: user.id },
    data: { data: nextData },
  });
  return nextExtras;
}

// Get all personal notes for current user
router.get('/notes', async (req, res) => {
  try {
    const record = await prisma.fsoTrackerState.findUnique({
      where: { user_id: req.user.id },
      select: { data: true },
    });
    const extras = getExtras(record?.data);
    res.json({ notes: extras.questionNotes });
  } catch (err) {
    console.error('Get notes error:', err);
    res.status(500).json({ error: 'Failed to load question notes.' });
  }
});

// Save or clear a personal note for a question
router.put('/notes/:questionId', async (req, res) => {
  try {
    const qId = String(req.params.questionId).trim();
    const note = String(req.body?.note || '').trim().slice(0, 1000);

    const nextExtras = await saveExtras(req.user, (extras) => {
      const nextNotes = { ...extras.questionNotes };
      if (note) {
        nextNotes[qId] = note;
      } else {
        delete nextNotes[qId];
      }
      return { ...extras, questionNotes: nextNotes };
    });

    res.json({ questionId: qId, note: nextExtras.questionNotes[qId] || '' });
  } catch (err) {
    console.error('Save note error:', err);
    res.status(500).json({ error: 'Failed to save note.' });
  }
});

// Get confidence ("50/50 Guess") tags for an attempt (owner or admin)
router.get('/guesses/:attemptId', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, user_id: true },
    });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    const record = await prisma.fsoTrackerState.findUnique({
      where: { user_id: attempt.user_id },
      select: { data: true },
    });
    const extras = getExtras(record?.data);
    const list = Array.isArray(extras.guessAttempts[String(attemptId)])
      ? extras.guessAttempts[String(attemptId)]
      : [];
    res.json({ questionIds: list });
  } catch (err) {
    console.error('Get guesses error:', err);
    res.status(500).json({ error: 'Failed to load confidence tags.' });
  }
});

// Toggle "50/50 Guess" tag for a question in an attempt
router.post('/guesses/:attemptId/toggle', async (req, res) => {
  try {
    const attemptId = Number(req.params.attemptId);
    const questionId = Number(req.body?.questionId);
    if (!Number.isFinite(questionId)) {
      return res.status(400).json({ error: 'Valid questionId is required.' });
    }

    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      select: { id: true, user_id: true },
    });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    const owner = await prisma.user.findUnique({
      where: { id: attempt.user_id },
      select: { id: true, username: true },
    });

    let isGuess = false;
    let updatedList = [];
    await saveExtras(owner, (extras) => {
      const key = String(attemptId);
      const current = new Set(
        Array.isArray(extras.guessAttempts[key]) ? extras.guessAttempts[key].map(Number) : []
      );
      if (current.has(questionId)) {
        current.delete(questionId);
        isGuess = false;
      } else {
        current.add(questionId);
        isGuess = true;
      }
      updatedList = Array.from(current);
      return {
        ...extras,
        guessAttempts: {
          ...extras.guessAttempts,
          [key]: updatedList,
        },
      };
    });

    res.json({ questionId, isGuess, questionIds: updatedList });
  } catch (err) {
    console.error('Toggle guess error:', err);
    res.status(500).json({ error: 'Failed to update confidence tag.' });
  }
});

// Submit a Question Issue / Errata Report
router.post('/errata', async (req, res) => {
  try {
    const questionId = Number(req.body?.questionId);
    const reason = String(req.body?.reason || 'Wrong answer key').trim().slice(0, 100);
    const details = String(req.body?.details || '').trim().slice(0, 1000);

    if (!Number.isFinite(questionId)) {
      return res.status(400).json({ error: 'Valid questionId is required.' });
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      include: { quiz: { select: { id: true, title: true } } },
    });
    if (!question) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const report = {
      id: crypto.randomUUID(),
      question_id: question.id,
      quiz_id: question.quiz_id,
      quiz_title: question.quiz?.title || 'Quiz',
      subject: question.subject || 'General',
      topic: question.topic || 'General',
      question_snippet: String(question.question_text || '').slice(0, 180),
      reason,
      details,
      status: 'open', // 'open' | 'resolved' | 'dismissed'
      admin_note: '',
      created_at: new Date().toISOString(),
      resolved_at: null,
    };

    await saveExtras(req.user, (extras) => ({
      ...extras,
      errataReports: [report, ...extras.errataReports].slice(0, 200),
    }));

    res.status(201).json({ report });
  } catch (err) {
    console.error('Create errata error:', err);
    res.status(500).json({ error: 'Failed to submit errata report.' });
  }
});

module.exports = router;
