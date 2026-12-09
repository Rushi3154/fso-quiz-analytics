#!/usr/bin/env node
/**
 * Automated HTML Quiz Migration Script
 *
 * Parses legacy HTML quiz files from the workspace root and seeds all
 * questions, options, correct answers, explanations, images, and subject/topic
 * hierarchies into SQLite via Prisma without truncation.
 *
 * Usage:
 *   node scripts/import-legacy-quiz.js
 *   node scripts/import-legacy-quiz.js --reset
 *   node scripts/import-legacy-quiz.js --file=legacy_quiz.html
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const SERVER_DIR = path.join(ROOT_DIR, 'server');

// Load server/.env if present, then fall back to local SQLite dev.db
try {
  require(path.join(SERVER_DIR, 'node_modules', 'dotenv')).config({
    path: path.join(SERVER_DIR, '.env'),
  });
} catch {
  // ignore if dotenv unavailable
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.join(SERVER_DIR, 'prisma', 'dev.db')}`;
}

const { PrismaClient } = require(path.join(SERVER_DIR, 'node_modules', '@prisma/client'));
const { parseHtmlQuiz } = require(path.join(SERVER_DIR, 'src', 'lib', 'quizParser'));

const prisma = new PrismaClient();

const DEFAULT_MASTER_FILES = [
  'legacy_quiz.html',
  'ALAAP_CCE_2026_Master_Mock_Test.html',
  'CCE_2026_Subject_Wise_Mock_Test.html',
  'FSO_Subject_Wise_Mock_Test.html',
];

async function seedQuizFile(filePath, { reset }) {
  const filename = path.basename(filePath);
  const rawHtml = fs.readFileSync(filePath, 'utf8');
  const parsed = parseHtmlQuiz(rawHtml, filename);

  if (!parsed.questions.length) {
    console.warn(`⚠️  Skipped ${filename}: 0 questions extracted.`);
    return { filename, title: parsed.title, skipped: true, seededCount: 0, subjects: {} };
  }

  const existing = await prisma.quiz.findFirst({
    where: { title: parsed.title },
    include: { _count: { select: { questions: true } } },
  });

  if (existing && !reset) {
    console.log(
      `⏭️  Already seeded "${parsed.title}" (${existing._count.questions} questions). Use --reset to re-seed.`
    );
    return {
      filename,
      title: parsed.title,
      skipped: true,
      seededCount: existing._count.questions,
      subjects: {},
    };
  }

  if (existing && reset) {
    await prisma.quiz.delete({ where: { id: existing.id } });
    console.log(`🗑️  Removed existing quiz "${parsed.title}" for clean re-seed.`);
  }

  const quiz = await prisma.quiz.create({
    data: {
      title: parsed.title,
      description: parsed.description,
      default_time_limit: parsed.default_time_limit,
      positive_marks: parsed.positive_marks,
      negative_marks: parsed.negative_marks,
    },
  });

  const CHUNK_SIZE = 200;
  let inserted = 0;
  const subjectCounts = {};
  const topicSet = new Set();
  let qImgCount = 0;
  let expImgCount = 0;

  for (let i = 0; i < parsed.questions.length; i += CHUNK_SIZE) {
    const chunk = parsed.questions.slice(i, i + CHUNK_SIZE).map((q) => {
      subjectCounts[q.subject] = (subjectCounts[q.subject] || 0) + 1;
      topicSet.add(`${q.subject}::${q.topic}`);
      if (q.question_image) qImgCount++;
      if (q.explanation_image) expImgCount++;
      return {
        quiz_id: quiz.id,
        subject: q.subject,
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
    inserted += chunk.length;
  }

  return {
    filename,
    quizId: quiz.id,
    title: parsed.title,
    skipped: false,
    seededCount: inserted,
    topicCount: topicSet.size,
    qImgCount,
    expImgCount,
    subjects: subjectCounts,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const fileArg = args.find((a) => a.startsWith('--file='));

  const targetFiles = fileArg
    ? [path.resolve(ROOT_DIR, fileArg.slice('--file='.length))]
    : DEFAULT_MASTER_FILES.map((f) => path.join(ROOT_DIR, f)).filter((p) => fs.existsSync(p));

  if (targetFiles.length === 0) {
    console.error('❌ No legacy HTML quiz files found in workspace root.');
    process.exit(1);
  }

  console.log('\n============================================================');
  console.log('  HTML QUIZ MIGRATION & SEEDING REPORT');
  console.log('============================================================');
  console.log(`Target files (${targetFiles.length}):`);
  targetFiles.forEach((f) => console.log(`  - ${path.basename(f)}`));
  console.log('');

  const reports = [];
  for (const filePath of targetFiles) {
    const rep = await seedQuizFile(filePath, { reset });
    reports.push(rep);
  }

  const totalDbQuestions = await prisma.question.count();
  const totalDbQuizzes = await prisma.quiz.count();

  console.log('\n--- Per-File Summary ---');
  for (const rep of reports) {
    if (rep.skipped) {
      console.log(`• ${rep.filename} -> "${rep.title}" [EXISTING/SKIPPED: ${rep.seededCount} questions]`);
    } else {
      console.log(
        `• ${rep.filename} -> Quiz #${rep.quizId} "${rep.title}": ${rep.seededCount} questions, ${rep.topicCount} topics, ${rep.qImgCount} Q-images, ${rep.expImgCount} Exp-images`
      );
      for (const [subj, cnt] of Object.entries(rep.subjects)) {
        console.log(`    - ${subj}: ${cnt} questions`);
      }
    }
  }

  console.log('\n--- Database Totals ---');
  console.log(`Total Quizzes in SQLite   : ${totalDbQuizzes}`);
  console.log(`Total Questions in SQLite : ${totalDbQuestions}`);
  console.log('============================================================\n');
}

main()
  .catch((err) => {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
