const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../lib/auth');
const {
  computeAttemptMetrics,
  isResponseCorrect,
  parseCorrectOptions,
} = require('../lib/scoring');

const router = express.Router();
router.use(requireAuth);

function isDeadlockError(err) {
  const msg = String(err?.message || '');
  return err?.code === 'P2034' || msg.includes('40P01') || msg.includes('deadlock detected');
}

async function withDeadlockRetry(fn, maxAttempts = 4) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (isDeadlockError(err) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 40 * attempt + Math.floor(Math.random() * 40)));
        continue;
      }
      throw err;
    }
  }
}

function buildSortedResponseUpdates(responses) {
  if (!Array.isArray(responses)) return [];
  const byQId = new Map();
  for (const r of responses) {
    if (!r || !r.questionId) continue;
    const qId = Number(r.questionId);
    const data = {};
    if (r.selectedOption !== undefined) {
      data.selected_option = r.selectedOption === null ? null : Number(r.selectedOption);
    }
    if (Number.isFinite(Number(r.timeSpentSeconds))) {
      data.time_spent_seconds = Math.max(0, Math.round(Number(r.timeSpentSeconds)));
    }
    if (typeof r.isBookmarked === 'boolean') {
      data.is_bookmarked = r.isBookmarked;
    }
    if (typeof r.isMarkedReview === 'boolean') {
      data.is_marked_review = r.isMarkedReview;
    }
    if (Object.keys(data).length > 0) {
      byQId.set(qId, { ...(byQId.get(qId) || {}), ...data });
    }
  }
  return Array.from(byQId.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([questionId, data]) => ({ questionId, data }));
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function evenlySample(arr, limit) {
  if (!limit || limit >= arr.length) return arr;
  if (limit === 1) return [arr[Math.floor((arr.length - 1) / 2)]];
  return Array.from({ length: limit }, (_, idx) => {
    const pos = Math.round((idx * (arr.length - 1)) / (limit - 1));
    return arr[pos];
  });
}

function formatAttemptResponseForClient(resp, attempt) {
  const q = resp.question;
  const isCompleted = Boolean(attempt.completed_at);
  const revealFeedback =
    isCompleted || (attempt.mode === 'practice' && resp.selected_option !== null);

  return {
    id: resp.id,
    question_id: resp.question_id,
    order_index: resp.order_index,
    selected_option: resp.selected_option,
    is_correct: revealFeedback ? resp.is_correct : null,
    time_spent_seconds: resp.time_spent_seconds,
    is_bookmarked: resp.is_bookmarked,
    is_marked_review: resp.is_marked_review,
    question: {
      id: q.id,
      subject: q.subject,
      topic: q.topic,
      difficulty: q.difficulty,
      question_text: q.question_text,
      options: q.options,
      question_image: q.question_image,
      exam_tag: q.exam_tag,
      ...(revealFeedback
        ? {
            correct_options: parseCorrectOptions(q.correct_option),
            explanation: q.explanation,
            explanation_image: q.explanation_image,
          }
        : {}),
    },
  };
}

// List user's attempts
router.get('/', async (req, res) => {
  try {
    const status = req.query.status; // 'active' | 'completed' | undefined
    const where = { user_id: req.user.id };
    if (status === 'active') where.completed_at = null;
    if (status === 'completed') where.completed_at = { not: null };

    const attempts = await prisma.attempt.findMany({
      where,
      orderBy: { started_at: 'desc' },
      take: 100,
      include: {
        quiz: { select: { id: true, title: true } },
        _count: { select: { responses: true } },
      },
    });

    res.json({ attempts });
  } catch (err) {
    console.error('List attempts error:', err);
    res.status(500).json({ error: 'Failed to load attempts.' });
  }
});

// Get latest active (in-progress) attempt for auto-resume banner
router.get('/active', async (req, res) => {
  try {
    const active = await prisma.attempt.findFirst({
      where: { user_id: req.user.id, completed_at: null },
      orderBy: { started_at: 'desc' },
      include: {
        quiz: { select: { id: true, title: true } },
        _count: { select: { responses: true } },
      },
    });

    if (!active) return res.json({ active: null });

    const answeredCount = await prisma.attemptResponse.count({
      where: { attempt_id: active.id, selected_option: { not: null } },
    });

    res.json({
      active: {
        ...active,
        total_questions: active._count.responses,
        answered_count: answeredCount,
      },
    });
  } catch (err) {
    console.error('Active attempt error:', err);
    res.status(500).json({ error: 'Failed to check active attempt.' });
  }
});

// Start a new quiz attempt (or custom drill / mistake bank practice)
router.post('/', async (req, res) => {
  try {
    const {
      quizId,
      subjects,
      topics,
      limit,
      rangeStart,
      rangeEnd,
      shuffle,
      mode = 'exam',
      positiveMarks,
      negativeMarks,
      timeLimitSeconds,
      questionIds,
      customTitle,
    } = req.body || {};

    let selectedQuestions = [];
    let resolvedQuizId = quizId ? Number(quizId) : null;
    let quiz = null;

    if (Array.isArray(questionIds) && questionIds.length > 0) {
      const uniqueIds = [...new Set(questionIds.map(Number).filter(Number.isFinite))];
      const matched = await prisma.question.findMany({
        where: { id: { in: uniqueIds } },
        orderBy: { id: 'asc' },
      });
      if (matched.length === 0) {
        return res.status(400).json({ error: 'No matching questions found for drill.' });
      }
      let pool = shuffle ? shuffleArray(matched) : matched;
      if (limit && Number(limit) > 0 && Number(limit) < pool.length) {
        pool = pool.slice(0, Number(limit));
      }
      selectedQuestions = pool;
      if (!resolvedQuizId) {
        // Ensure a lightweight container quiz exists for custom/mistake drills
        const drillTitle = customTitle || '[Drill] Custom Practice';
        let drillQuiz = await prisma.quiz.findFirst({ where: { title: drillTitle } });
        if (!drillQuiz) {
          drillQuiz = await prisma.quiz.create({
            data: {
              title: drillTitle,
              description: 'Targeted drill or Mistake Bank re-test session',
              positive_marks: 1,
              negative_marks: 0.25,
            },
          });
        }
        quiz = drillQuiz;
        resolvedQuizId = drillQuiz.id;
      }
    } else {
      if (!resolvedQuizId) {
        return res.status(400).json({ error: 'quizId or questionIds is required.' });
      }
      quiz = await prisma.quiz.findUnique({ where: { id: resolvedQuizId } });
      if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

      const where = { quiz_id: resolvedQuizId };
      if (Array.isArray(subjects) && subjects.length > 0) {
        where.subject = { in: subjects };
      }
      if (Array.isArray(topics) && topics.length > 0) {
        where.topic = { in: topics };
      }

      const allMatching = await prisma.question.findMany({
        where,
        orderBy: { id: 'asc' },
      });

      if (allMatching.length === 0) {
        return res.status(400).json({ error: 'No questions match the selected filters.' });
      }

      let pool = allMatching;
      if (Number.isInteger(rangeStart) && Number.isInteger(rangeEnd) && rangeEnd >= rangeStart) {
        pool = allMatching.slice(Math.max(0, rangeStart - 1), rangeEnd);
      }
      if (limit && Number(limit) > 0 && Number(limit) < pool.length) {
        pool = evenlySample(pool, Number(limit));
      }
      selectedQuestions = shuffle ? shuffleArray(pool) : pool;
    }

    if (!quiz && resolvedQuizId) {
      quiz = await prisma.quiz.findUnique({ where: { id: resolvedQuizId } });
    }

    const pos = Number.isFinite(Number(positiveMarks))
      ? Number(positiveMarks)
      : quiz?.positive_marks ?? 1;
    const neg = Number.isFinite(Number(negativeMarks))
      ? Number(negativeMarks)
      : quiz?.negative_marks ?? 0.25;
    const tLimit =
      timeLimitSeconds !== undefined && timeLimitSeconds !== null && Number(timeLimitSeconds) > 0
        ? Number(timeLimitSeconds)
        : null;

    const attempt = await prisma.$transaction(async (tx) => {
      const created = await tx.attempt.create({
        data: {
          user_id: req.user.id,
          quiz_id: resolvedQuizId,
          mode: mode === 'practice' ? 'practice' : 'exam',
          positive_marks: pos,
          negative_marks: neg,
          time_limit_seconds: tLimit,
          max_score: Number((selectedQuestions.length * pos).toFixed(2)),
          skipped_count: selectedQuestions.length,
          subject_filter:
            Array.isArray(subjects) && subjects.length > 0
              ? subjects.join(', ')
              : customTitle || null,
        },
      });

      const responseRows = selectedQuestions.map((q, index) => ({
        attempt_id: created.id,
        question_id: q.id,
        order_index: index,
      }));
      await tx.attemptResponse.createMany({ data: responseRows });

      return created;
    });

    res.status(201).json({ attemptId: attempt.id });
  } catch (err) {
    console.error('Start attempt error:', err);
    res.status(500).json({ error: 'Failed to start quiz attempt.' });
  }
});

// Get attempt details + ordered questions (for active runner or post-quiz review)
router.get('/:id', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      include: {
        user: { select: { id: true, username: true, email: true } },
        quiz: { select: { id: true, title: true, description: true } },
        responses: {
          orderBy: { order_index: 'asc' },
          include: { question: true },
        },
      },
    });

    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    const formattedResponses = attempt.responses.map((r) =>
      formatAttemptResponseForClient(r, attempt)
    );

    res.json({
      attempt: {
        id: attempt.id,
        user_id: attempt.user_id,
        user: attempt.user,
        quiz_id: attempt.quiz_id,
        quiz: attempt.quiz,
        started_at: attempt.started_at,
        completed_at: attempt.completed_at,
        total_score: attempt.total_score,
        max_score: attempt.max_score,
        accuracy_percentage: attempt.accuracy_percentage,
        total_time_seconds: attempt.total_time_seconds,
        correct_count: attempt.correct_count,
        incorrect_count: attempt.incorrect_count,
        skipped_count: attempt.skipped_count,
        mode: attempt.mode,
        positive_marks: attempt.positive_marks,
        negative_marks: attempt.negative_marks,
        time_limit_seconds: attempt.time_limit_seconds,
        subject_filter: attempt.subject_filter,
        responses: formattedResponses,
      },
    });
  } catch (err) {
    console.error('Get attempt error:', err);
    res.status(500).json({ error: 'Failed to load attempt.' });
  }
});

// Auto-save progress (selected options, time spent, marked for review, bookmarks)
router.patch('/:id/progress', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }
    if (attempt.completed_at) {
      return res.status(400).json({ error: 'Attempt already completed.' });
    }

    const { totalTimeSeconds, responses } = req.body || {};
    const sortedUpdates = buildSortedResponseUpdates(responses);

    await withDeadlockRetry(async () => {
      const ops = [];
      if (Number.isFinite(Number(totalTimeSeconds))) {
        ops.push(
          prisma.attempt.update({
            where: { id: attemptId },
            data: { total_time_seconds: Math.max(0, Math.round(Number(totalTimeSeconds))) },
          })
        );
      }

      for (const item of sortedUpdates) {
        ops.push(
          prisma.attemptResponse.updateMany({
            where: { attempt_id: attemptId, question_id: item.questionId },
            data: item.data,
          })
        );
      }

      if (ops.length > 0) {
        await prisma.$transaction(ops);
      }
    });

    res.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    console.error('Auto-save error:', err);
    res.status(500).json({ error: 'Failed to auto-save progress.' });
  }
});

// Practice mode immediate check
router.post('/:id/check-answer', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const { questionId, selectedOption, timeSpentSeconds } = req.body || {};

    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }
    if (attempt.completed_at) {
      return res.status(400).json({ error: 'Attempt already submitted.' });
    }

    const resp = await prisma.attemptResponse.findFirst({
      where: { attempt_id: attemptId, question_id: Number(questionId) },
      include: { question: true },
    });
    if (!resp) return res.status(404).json({ error: 'Question not in attempt.' });

    const sel = selectedOption === null || selectedOption === undefined ? null : Number(selectedOption);
    const correct = sel === null ? null : isResponseCorrect(sel, resp.question.correct_option);

    await prisma.attemptResponse.update({
      where: { id: resp.id },
      data: {
        selected_option: sel,
        is_correct: correct,
        ...(Number.isFinite(Number(timeSpentSeconds))
          ? { time_spent_seconds: Math.max(0, Math.round(Number(timeSpentSeconds))) }
          : {}),
      },
    });

    res.json({
      questionId: resp.question_id,
      selected_option: sel,
      is_correct: correct,
      correct_options: parseCorrectOptions(resp.question.correct_option),
      explanation: resp.question.explanation,
      explanation_image: resp.question.explanation_image,
    });
  } catch (err) {
    console.error('Practice check error:', err);
    res.status(500).json({ error: 'Failed to check answer.' });
  }
});

// Toggle bookmark (works during active quiz and post-quiz review)
router.post('/:id/bookmark', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const { questionId, isBookmarked } = req.body || {};

    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }

    await prisma.attemptResponse.updateMany({
      where: { attempt_id: attemptId, question_id: Number(questionId) },
      data: { is_bookmarked: Boolean(isBookmarked) },
    });

    res.json({ ok: true, is_bookmarked: Boolean(isBookmarked) });
  } catch (err) {
    console.error('Bookmark error:', err);
    res.status(500).json({ error: 'Failed to update bookmark.' });
  }
});

// Submit attempt & compute authoritative scores server-side
router.post('/:id/submit', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }
    if (attempt.completed_at) {
      return res.status(400).json({ error: 'Attempt already submitted.' });
    }

    const { totalTimeSeconds, responses: finalResponses } = req.body || {};
    const sortedUpdates = buildSortedResponseUpdates(finalResponses);

    const completedAttempt = await withDeadlockRetry(() =>
      prisma.$transaction(async (tx) => {
        for (const item of sortedUpdates) {
          await tx.attemptResponse.updateMany({
            where: { attempt_id: attemptId, question_id: item.questionId },
            data: item.data,
          });
        }

        const allResponses = await tx.attemptResponse.findMany({
          where: { attempt_id: attemptId },
          include: { question: true },
          orderBy: { order_index: 'asc' },
        });

        const metrics = computeAttemptMetrics(
          allResponses,
          attempt.positive_marks,
          attempt.negative_marks
        );

        const trueIds = [];
        const falseIds = [];
        const nullIds = [];
        for (const item of metrics.evaluated) {
          if (item.is_correct === true) trueIds.push(item.id);
          else if (item.is_correct === false) falseIds.push(item.id);
          else nullIds.push(item.id);
        }

        if (trueIds.length > 0) {
          await tx.attemptResponse.updateMany({
            where: { id: { in: trueIds } },
            data: { is_correct: true },
          });
        }
        if (falseIds.length > 0) {
          await tx.attemptResponse.updateMany({
            where: { id: { in: falseIds } },
            data: { is_correct: false },
          });
        }
        if (nullIds.length > 0) {
          await tx.attemptResponse.updateMany({
            where: { id: { in: nullIds } },
            data: { is_correct: null },
          });
        }

        const finalTotalTime = Number.isFinite(Number(totalTimeSeconds))
          ? Math.max(metrics.total_time_seconds, Math.round(Number(totalTimeSeconds)))
          : metrics.total_time_seconds;

        return tx.attempt.update({
          where: { id: attemptId },
          data: {
            completed_at: new Date(),
            total_score: metrics.total_score,
            max_score: metrics.max_score,
            accuracy_percentage: metrics.accuracy_percentage,
            total_time_seconds: finalTotalTime,
            correct_count: metrics.correct_count,
            incorrect_count: metrics.incorrect_count,
            skipped_count: metrics.skipped_count,
          },
        });
      })
    );

    res.json({ attempt: completedAttempt });
  } catch (err) {
    console.error('Submit attempt error:', err);
    res.status(500).json({ error: 'Failed to submit attempt.' });
  }
});

// Delete an active/abandoned or completed attempt
router.delete('/:id', async (req, res) => {
  try {
    const attemptId = Number(req.params.id);
    const attempt = await prisma.attempt.findUnique({ where: { id: attemptId } });
    if (!attempt || (attempt.user_id !== req.user.id && !req.user.isAdmin)) {
      return res.status(404).json({ error: 'Attempt not found.' });
    }
    await prisma.attempt.delete({ where: { id: attemptId } });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete attempt error:', err);
    res.status(500).json({ error: 'Failed to delete attempt.' });
  }
});

module.exports = router;
