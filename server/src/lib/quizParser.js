const cheerio = require('cheerio');
const { serializeCorrectOption } = require('./scoring');

/**
 * Extracts a balanced JSON object literal starting right after `marker` (e.g. "const DB = ").
 * Avoids regex backtracking on 18MB+ single-line HTML files.
 */
function extractAssignedJson(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;

  let start = html.indexOf('{', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const jsonSlice = html.slice(start, i + 1);
        return JSON.parse(jsonSlice);
      }
    }
  }
  return null;
}

/**
 * Normalizes a parsed `const DB = { units, chapters }` structure.
 */
function normalizeDbStructure(db, fallbackTitle, fallbackDesc) {
  const unitByChapterId = new Map();
  if (Array.isArray(db.units)) {
    for (const unit of db.units) {
      const unitTitle = String(unit.title || 'General').trim();
      if (Array.isArray(unit.chapters)) {
        for (const chId of unit.chapters) {
          unitByChapterId.set(String(chId), unitTitle);
        }
      }
    }
  }

  const questions = [];
  const chapters = db.chapters || {};
  for (const [chId, ch] of Object.entries(chapters)) {
    const subject = unitByChapterId.get(String(chId)) || 'General';
    const topic = String(ch.title || `Topic ${chId}`).trim();
    const list = Array.isArray(ch.questions) ? ch.questions : [];

    for (const q of list) {
      if (!q || !q.q || !Array.isArray(q.o) || q.o.length < 2) continue;
      questions.push({
        subject,
        topic,
        difficulty: normalizeDifficulty(q.difficulty || q.diff),
        question_text: String(q.q).trim(),
        options: q.o.map((opt) => String(opt)),
        correct_option: serializeCorrectOption(q.a ?? 0),
        explanation: String(q.exp || '').trim(),
        question_image: q.img ? String(q.img) : null,
        explanation_image: q.simg ? String(q.simg) : null,
        exam_tag: q.exam ? String(q.exam).trim() : null,
      });
    }
  }

  return {
    title: fallbackTitle,
    description: fallbackDesc,
    positive_marks: 1,
    negative_marks: 0.25,
    default_time_limit: null,
    questions,
  };
}

/**
 * Normalizes `{ subjects: [{ name, unitTitle, questions: [...] }] }` (PDF_BANK / demoBank / JSON).
 */
function normalizeSubjectsBank(bank, fallbackTitle, fallbackDesc) {
  const questions = [];
  for (const subj of bank.subjects || []) {
    const subjectName = String(subj.unitTitle || subj.subject || subj.name || 'General').trim();
    const topicName = String(subj.chapterTitle || subj.topic || subj.name || 'General').trim();

    for (const q of subj.questions || []) {
      const qText = q.question_text ?? q.question ?? q.q;
      const opts = q.options ?? q.o;
      const ans = q.correct_option ?? q.answer ?? q.a;
      const exp = q.explanation ?? q.exp ?? '';

      if (!qText || !Array.isArray(opts) || opts.length < 2) continue;
      questions.push({
        subject: String(q.subject || subjectName).trim() || 'General',
        topic: String(q.topic || q.chapterTitle || topicName).trim() || 'General',
        difficulty: normalizeDifficulty(q.difficulty),
        question_text: String(qText).trim(),
        options: opts.map((o) => String(o)),
        correct_option: serializeCorrectOption(ans ?? 0),
        explanation: String(exp).trim(),
        question_image: q.question_image || q.img || null,
        explanation_image: q.explanation_image || q.simg || null,
        exam_tag: q.exam_tag || q.exam || null,
      });
    }
  }

  return {
    title: String(bank.title || fallbackTitle).trim(),
    description: String(bank.description || fallbackDesc).trim(),
    positive_marks: Number.isFinite(Number(bank.positive_marks)) ? Number(bank.positive_marks) : 1,
    negative_marks: Number.isFinite(Number(bank.negative_marks)) ? Number(bank.negative_marks) : 0.25,
    default_time_limit: bank.default_time_limit ? Number(bank.default_time_limit) : null,
    questions,
  };
}

function normalizeDifficulty(val) {
  if (!val) return 'Medium';
  const s = String(val).trim().toLowerCase();
  if (s === 'easy') return 'Easy';
  if (s === 'hard') return 'Hard';
  return 'Medium';
}

/**
 * Fallback DOM parser for generic HTML quiz files without embedded JS constants.
 */
function parseGenericHtmlDom($, fallbackTitle, fallbackDesc) {
  const questions = [];
  let currentSubject = $('h1').first().text().trim() || 'General';
  let currentTopic = 'General';

  const blocks = $('.question, .question-card, [data-question], article.quiz-item');
  if (blocks.length > 0) {
    blocks.each((_, el) => {
      const $el = $(el);
      const prevSection = $el.prevAll('h2, h3').first().text().trim();
      const subj = $el.attr('data-subject') || currentSubject;
      const topic = $el.attr('data-topic') || prevSection || currentTopic;

      const qText =
        $el.find('.question-text, .q-text, h4, p').first().text().trim() ||
        $el.attr('data-question') ||
        '';
      const opts = [];
      $el.find('.option, li, label').each((__, optEl) => {
        const t = $(optEl).text().trim();
        if (t) opts.push(t);
      });

      const ansAttr = $el.attr('data-answer');
      let ansIdx = ansAttr !== undefined ? Number(ansAttr) : 0;
      if (!Number.isInteger(ansIdx) || ansIdx < 0) {
        const correctIdx = $el
          .find('.option, li, label')
          .toArray()
          .findIndex((o) => $(o).hasClass('correct') || $(o).attr('data-correct') === 'true');
        ansIdx = correctIdx >= 0 ? correctIdx : 0;
      }

      const explanation = $el.find('.explanation, .exp').text().trim();
      if (qText && opts.length >= 2) {
        questions.push({
          subject: subj,
          topic,
          difficulty: normalizeDifficulty($el.attr('data-difficulty')),
          question_text: qText,
          options: opts,
          correct_option: serializeCorrectOption(ansIdx),
          explanation,
          question_image: null,
          explanation_image: null,
          exam_tag: null,
        });
      }
    });
  }

  return {
    title: fallbackTitle,
    description: fallbackDesc,
    positive_marks: 1,
    negative_marks: 0.25,
    default_time_limit: null,
    questions,
  };
}

/**
 * Parses an HTML quiz file string into normalized `{ title, description, ..., questions }`.
 */
function parseHtmlQuiz(htmlContent, filename = 'Imported Quiz') {
  const baseName = filename.replace(/\.html?$/i, '').replace(/[_-]+/g, ' ').trim();
  const titleMatch = htmlContent.match(/<title>([\s\S]*?)<\/title>/i);
  const h1Match = htmlContent.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const headerPMatch = htmlContent.match(/<header[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);

  const cleanText = (s) => (s ? s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '');
  const title = cleanText(titleMatch?.[1]) || cleanText(h1Match?.[1]) || baseName || 'Imported HTML Quiz';
  const description = cleanText(headerPMatch?.[1]) || `Imported from ${filename}`;

  // 1. Check `const DB = {...}`
  const dbObj = extractAssignedJson(htmlContent, 'const DB =') || extractAssignedJson(htmlContent, 'const DB=');
  if (dbObj && dbObj.chapters) {
    return normalizeDbStructure(dbObj, title, description);
  }

  // 2. Check `const PDF_BANK = {...}` or `const demoBank = {...}`
  const pdfBank =
    extractAssignedJson(htmlContent, 'const PDF_BANK =') ||
    extractAssignedJson(htmlContent, 'const demoBank =');
  if (pdfBank && Array.isArray(pdfBank.subjects)) {
    return normalizeSubjectsBank(pdfBank, title, description);
  }

  // 3. Generic HTML DOM fallback
  const $ = cheerio.load(htmlContent);
  return parseGenericHtmlDom($, title, description);
}

/**
 * Parses a JSON quiz payload (string or object) into normalized `{ title, ..., questions }`.
 */
function parseJsonQuiz(jsonInput, filename = 'Imported Quiz') {
  const data = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  const fallbackTitle = filename.replace(/\.json$/i, '').replace(/[_-]+/g, ' ').trim() || 'Imported JSON Quiz';

  if (data && Array.isArray(data.subjects)) {
    return normalizeSubjectsBank(data, fallbackTitle, `Imported from ${filename}`);
  }

  if (data && data.chapters) {
    return normalizeDbStructure(data, data.title || fallbackTitle, data.description || `Imported from ${filename}`);
  }

  const rawList = Array.isArray(data) ? data : Array.isArray(data?.questions) ? data.questions : [];
  const questions = [];
  for (const q of rawList) {
    const qText = q.question_text ?? q.question ?? q.q;
    const opts = q.options ?? q.o;
    const ans = q.correct_option ?? q.answer ?? q.a;
    if (!qText || !Array.isArray(opts) || opts.length < 2) continue;

    questions.push({
      subject: String(q.subject || data?.subject || 'General').trim(),
      topic: String(q.topic || data?.topic || 'General').trim(),
      difficulty: normalizeDifficulty(q.difficulty),
      question_text: String(qText).trim(),
      options: opts.map((o) => String(o)),
      correct_option: serializeCorrectOption(ans ?? 0),
      explanation: String(q.explanation ?? q.exp ?? '').trim(),
      question_image: q.question_image || q.img || null,
      explanation_image: q.explanation_image || q.simg || null,
      exam_tag: q.exam_tag || q.exam || null,
    });
  }

  return {
    title: String(data?.title || fallbackTitle).trim(),
    description: String(data?.description || `Imported from ${filename}`).trim(),
    positive_marks: Number.isFinite(Number(data?.positive_marks)) ? Number(data.positive_marks) : 1,
    negative_marks: Number.isFinite(Number(data?.negative_marks)) ? Number(data.negative_marks) : 0.25,
    default_time_limit: data?.default_time_limit ? Number(data.default_time_limit) : null,
    questions,
  };
}

module.exports = {
  parseHtmlQuiz,
  parseJsonQuiz,
  extractAssignedJson,
};
