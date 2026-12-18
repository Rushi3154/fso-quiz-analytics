const express = require('express');
const multer = require('multer');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../lib/auth');
const { parseHtmlQuiz, parseJsonQuiz } = require('../lib/quizParser');
const { parseCorrectOptions, serializeCorrectOption } = require('../lib/scoring');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

router.use(requireAuth);

// Short-lived in-memory cache for quiz catalog + 12k-row subject groupBy
const CATALOG_TTL_MS = 2 * 60 * 1000;
let catalogCache = { data: null, expiresAt: 0 };

function invalidateCatalogCache() {
  catalogCache = { data: null, expiresAt: 0 };
}

async function getQuizCatalog() {
  const now = Date.now();
  if (catalogCache.data && now < catalogCache.expiresAt) {
    return catalogCache.data;
  }
  const [quizzes, subjectGroups] = await Promise.all([
    prisma.quiz.findMany({
      orderBy: { created_at: 'desc' },
      include: { _count: { select: { questions: true } } },
    }),
    prisma.question.groupBy({
      by: ['quiz_id', 'subject'],
      _count: { id: true },
    }),
  ]);
  const subjectsByQuiz = new Map();
  for (const row of subjectGroups) {
    if (!subjectsByQuiz.has(row.quiz_id)) subjectsByQuiz.set(row.quiz_id, []);
    subjectsByQuiz.get(row.quiz_id).push({
      subject: row.subject,
      count: row._count.id,
    });
  }
  const data = { quizzes, subjectsByQuiz };
  catalogCache = { data, expiresAt: now + CATALOG_TTL_MS };
  return data;
}

// List all quizzes with question & subject summaries
router.get('/', async (req, res) => {
  try {
    const [{ quizzes, subjectsByQuiz }, userAttempts] = await Promise.all([
      getQuizCatalog(),
      prisma.attempt.findMany({
        where: { user_id: req.user.id, completed_at: { not: null } },
        orderBy: { completed_at: 'desc' },
        select: {
          quiz_id: true,
          accuracy_percentage: true,
          total_score: true,
          max_score: true,
          completed_at: true,
        },
      }),
    ]);

    const attemptsByQuiz = new Map();
    for (const att of userAttempts) {
      if (!attemptsByQuiz.has(att.quiz_id)) {
        attemptsByQuiz.set(att.quiz_id, { count: 0, latest: att });
      }
      attemptsByQuiz.get(att.quiz_id).count += 1;
    }

    const result = quizzes
      .filter((q) => !q.title.startsWith('[Drill]'))
      .map((q) => {
        const attInfo = attemptsByQuiz.get(q.id);
        return {
          ...q,
          question_count: q._count.questions,
          subjects: (subjectsByQuiz.get(q.id) || []).sort((a, b) => b.count - a.count),
          user_attempt_count: attInfo?.count || 0,
          latest_attempt: attInfo?.latest || null,
        };
      });

    res.json({ quizzes: result });
  } catch (err) {
    console.error('List quizzes error:', err);
    res.status(500).json({ error: 'Failed to load quizzes.' });
  }
});

// Global Quick Question Search across all quizzes (Gujarati & English)
router.get('/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const subject = String(req.query.subject || '').trim();
    const quizId = req.query.quizId && req.query.quizId !== 'ALL' ? Number(req.query.quizId) : null;
    const limit = Math.min(60, Math.max(5, Number(req.query.limit || 30)));

    if (!q || q.length < 2) {
      return res.json({ questions: [], total: 0 });
    }

    const isPostgres = String(process.env.DATABASE_URL || '').startsWith('postgres');
    const containsFilter = isPostgres
      ? { contains: q, mode: 'insensitive' }
      : { contains: q };

    const where = {
      OR: [
        { question_text: containsFilter },
        { explanation: containsFilter },
        { topic: containsFilter },
        { subject: containsFilter },
      ],
    };
    if (subject && subject !== 'ALL') where.subject = subject;
    if (quizId) where.quiz_id = quizId;

    const [total, rows] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        take: limit,
        orderBy: { id: 'asc' },
        include: {
          quiz: { select: { id: true, title: true } },
        },
      }),
    ]);

    res.json({
      total,
      questions: rows.map((row) => ({
        id: row.id,
        quiz_id: row.quiz_id,
        quiz_title: row.quiz?.title || 'Quiz',
        subject: row.subject,
        topic: row.topic,
        difficulty: row.difficulty,
        question_text: row.question_text,
        options: row.options,
        correct_options: parseCorrectOptions(row.correct_option),
        explanation: row.explanation,
        question_image: row.question_image,
        explanation_image: row.explanation_image,
        exam_tag: row.exam_tag,
      })),
    });
  } catch (err) {
    console.error('Search questions error:', err);
    res.status(500).json({ error: 'Failed to search question bank.' });
  }
});

// Get single quiz details + subject/topic tree
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const quiz = await prisma.quiz.findUnique({
      where: { id },
      include: { _count: { select: { questions: true } } },
    });
    if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

    const topicGroups = await prisma.question.groupBy({
      by: ['subject', 'topic'],
      where: { quiz_id: id },
      _count: { id: true },
    });

    const subjectMap = new Map();
    for (const row of topicGroups) {
      if (!subjectMap.has(row.subject)) {
        subjectMap.set(row.subject, { subject: row.subject, count: 0, topics: [] });
      }
      const entry = subjectMap.get(row.subject);
      entry.count += row._count.id;
      entry.topics.push({ topic: row.topic, count: row._count.id });
    }

    const subjects = Array.from(subjectMap.values()).map((s) => ({
      ...s,
      topics: s.topics.sort((a, b) => b.count - a.count),
    }));

    res.json({
      quiz: {
        ...quiz,
        question_count: quiz._count.questions,
        subjects,
      },
    });
  } catch (err) {
    console.error('Get quiz error:', err);
    res.status(500).json({ error: 'Failed to load quiz details.' });
  }
});

// Paginated question list for management & Bulk Subject/Topic Editor
router.get('/:id/questions', async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const subject = req.query.subject ? String(req.query.subject) : undefined;
    const topic = req.query.topic ? String(req.query.topic) : undefined;
    const search = req.query.search ? String(req.query.search).trim() : undefined;

    const where = { quiz_id: quizId };
    if (subject && subject !== 'ALL') where.subject = subject;
    if (topic && topic !== 'ALL') where.topic = topic;
    if (search) {
      where.OR = [
        { question_text: { contains: search } },
        { topic: { contains: search } },
        { subject: { contains: search } },
      ];
    }

    const [total, questions] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          quiz_id: true,
          subject: true,
          topic: true,
          difficulty: true,
          question_text: true,
          options: true,
          correct_option: true,
          explanation: true,
          exam_tag: true,
        },
      }),
    ]);

    res.json({
      questions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    console.error('List questions error:', err);
    res.status(500).json({ error: 'Failed to fetch questions.' });
  }
});

// Create a manual quiz (optionally with questions)
router.post('/', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Quiz title is required.' });

    const description = String(req.body?.description || '').trim();
    const default_time_limit = req.body?.default_time_limit
      ? Number(req.body.default_time_limit)
      : null;
    const positive_marks = Number.isFinite(Number(req.body?.positive_marks))
      ? Number(req.body.positive_marks)
      : 1;
    const negative_marks = Number.isFinite(Number(req.body?.negative_marks))
      ? Number(req.body.negative_marks)
      : 0.25;
    const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    const quiz = await prisma.quiz.create({
      data: {
        title,
        description,
        default_time_limit,
        positive_marks,
        negative_marks,
      },
    });

    if (questions.length > 0) {
      const rows = questions
        .filter((q) => q.question_text && Array.isArray(q.options) && q.options.length >= 2)
        .map((q) => ({
          quiz_id: quiz.id,
          subject: String(q.subject || 'General').trim() || 'General',
          topic: String(q.topic || 'General').trim() || 'General',
          difficulty: String(q.difficulty || 'Medium').trim(),
          question_text: String(q.question_text).trim(),
          options: q.options.map((o) => String(o)),
          correct_option: serializeCorrectOption(q.correct_option ?? 0),
          explanation: String(q.explanation || '').trim(),
          exam_tag: q.exam_tag ? String(q.exam_tag).trim() : null,
        }));
      if (rows.length > 0) {
        await prisma.question.createMany({ data: rows });
      }
    }

    const fullQuiz = await prisma.quiz.findUnique({
      where: { id: quiz.id },
      include: { _count: { select: { questions: true } } },
    });

    invalidateCatalogCache();
    res.status(201).json({ quiz: fullQuiz });
  } catch (err) {
    console.error('Create quiz error:', err);
    res.status(500).json({ error: 'Failed to create quiz.' });
  }
});

// Add a question to an existing quiz
router.post('/:id/questions', async (req, res) => {
  try {
    const quizId = Number(req.params.id);
    const quiz = await prisma.quiz.findUnique({ where: { id: quizId } });
    if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

    const { question_text, options, correct_option, explanation, subject, topic, difficulty } =
      req.body || {};

    if (!question_text || !Array.isArray(options) || options.length < 2) {
      return res
        .status(400)
        .json({ error: 'Question text and at least 2 options are required.' });
    }

    const question = await prisma.question.create({
      data: {
        quiz_id: quizId,
        subject: String(subject || 'General').trim() || 'General',
        topic: String(topic || 'General').trim() || 'General',
        difficulty: String(difficulty || 'Medium').trim(),
        question_text: String(question_text).trim(),
        options: options.map((o) => String(o).trim()),
        correct_option: serializeCorrectOption(correct_option ?? 0),
        explanation: String(explanation || '').trim(),
      },
    });

    invalidateCatalogCache();
    res.status(201).json({ question });
  } catch (err) {
    console.error('Add question error:', err);
    res.status(500).json({ error: 'Failed to add question.' });
  }
});

// Import HTML or JSON quiz file
router.post('/import', upload.single('file'), async (req, res) => {
  try {
    let filename = req.body?.filename || req.file?.originalname || 'Imported Quiz';
    let content = req.file ? req.file.buffer.toString('utf8') : req.body?.content;

    if (!content) {
      return res.status(400).json({ error: 'Please provide an HTML or JSON quiz file.' });
    }

    const isJson =
      filename.toLowerCase().endsWith('.json') ||
      (typeof content === 'string' && content.trim().startsWith('{')) ||
      (typeof content === 'string' && content.trim().startsWith('['));

    const parsed = isJson ? parseJsonQuiz(content, filename) : parseHtmlQuiz(content, filename);

    if (!parsed.questions.length) {
      return res.status(400).json({
        error:
          'Could not extract any valid questions from the uploaded file. Ensure it follows HTML quiz or JSON bank format.',
      });
    }

    const customTitle = String(req.body?.title || '').trim();
    const defaultSubject = String(req.body?.defaultSubject || '').trim();

    const quiz = await prisma.quiz.create({
      data: {
        title: customTitle || parsed.title,
        description: parsed.description,
        default_time_limit: parsed.default_time_limit,
        positive_marks: parsed.positive_marks,
        negative_marks: parsed.negative_marks,
      },
    });

    const CHUNK_SIZE = 400;
    const subjectsSet = new Set();
    for (let i = 0; i < parsed.questions.length; i += CHUNK_SIZE) {
      const chunk = parsed.questions.slice(i, i + CHUNK_SIZE).map((q) => {
        const subj = q.subject === 'General' && defaultSubject ? defaultSubject : q.subject;
        subjectsSet.add(subj);
        return {
          quiz_id: quiz.id,
          subject: subj,
          topic: q.topic,
          difficulty: q.difficulty,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation,
          question_image: q.question_image,
          explanation_image: q.explanation_image,
          exam_tag: q.exam_tag,
        };
      });
      await prisma.question.createMany({ data: chunk });
    }

    invalidateCatalogCache();
    res.status(201).json({
      quiz,
      importedCount: parsed.questions.length,
      subjects: Array.from(subjectsSet),
    });
  } catch (err) {
    console.error('Import quiz error:', err);
    res.status(500).json({ error: `Import failed: ${err.message}` });
  }
});

// Bulk Subject / Topic / Difficulty Editor
router.patch('/questions/bulk', async (req, res) => {
  try {
    const { questionIds, quizId, filterSubject, filterTopic, updates } = req.body || {};
    if (!updates || (!updates.subject && !updates.topic && !updates.difficulty)) {
      return res.status(400).json({ error: 'Provide at least one field to update.' });
    }

    const data = {};
    if (updates.subject && String(updates.subject).trim()) {
      data.subject = String(updates.subject).trim();
    }
    if (updates.topic && String(updates.topic).trim()) {
      data.topic = String(updates.topic).trim();
    }
    if (updates.difficulty && String(updates.difficulty).trim()) {
      data.difficulty = String(updates.difficulty).trim();
    }

    let where;
    if (Array.isArray(questionIds) && questionIds.length > 0) {
      where = { id: { in: questionIds.map(Number) } };
    } else if (quizId) {
      where = { quiz_id: Number(quizId) };
      if (filterSubject && filterSubject !== 'ALL') where.subject = String(filterSubject);
      if (filterTopic && filterTopic !== 'ALL') where.topic = String(filterTopic);
    } else {
      return res.status(400).json({ error: 'Specify questionIds or quizId filter.' });
    }

    const result = await prisma.question.updateMany({ where, data });
    invalidateCatalogCache();
    res.json({ updatedCount: result.count });
  } catch (err) {
    console.error('Bulk update error:', err);
    res.status(500).json({ error: 'Failed to bulk update questions.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.quiz.delete({ where: { id } });
    invalidateCatalogCache();
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete quiz error:', err);
    res.status(500).json({ error: 'Failed to delete quiz.' });
  }
});

module.exports = router;
