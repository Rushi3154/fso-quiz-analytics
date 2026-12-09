const express = require('express');
const prisma = require('../lib/prisma');
const { requireAuth } = require('../lib/auth');
const { parseCorrectOptions } = require('../lib/scoring');

const router = express.Router();
router.use(requireAuth);

function buildDateRangeFilter(from, to) {
  const filter = { not: null };
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) filter.gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      d.setHours(23, 59, 59, 999);
      filter.lte = d;
    }
  }
  return filter;
}

function classifyQuadrant(avgTime, accuracy, timeThreshold) {
  const accurate = accuracy >= 60;
  const fast = avgTime <= timeThreshold;
  if (fast && accurate) return 'Mastered';
  if (!fast && accurate) return 'Needs Speed';
  if (fast && !accurate) return 'Careless / Guessing';
  return 'Critical Gap';
}

function computeMedian(values) {
  if (!values.length) return 30;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Number(Math.max(5, med).toFixed(1));
}

async function computeDashboardData(userId, query = {}) {
  const { from, to, subject, quizId } = query;
  const completedFilter = buildDateRangeFilter(from, to);

  const attemptWhere = {
    user_id: userId,
    completed_at: completedFilter,
  };
  if (quizId && quizId !== 'ALL') {
    attemptWhere.quiz_id = Number(quizId);
  }

  const attempts = await prisma.attempt.findMany({
    where: attemptWhere,
    orderBy: { completed_at: 'asc' },
    include: {
      quiz: { select: { id: true, title: true } },
      responses: {
        include: {
          question: {
            select: {
              id: true,
              subject: true,
              topic: true,
              difficulty: true,
              quiz_id: true,
            },
          },
        },
      },
    },
  });

  const allSubjectsSet = new Set();
  const subjectMap = new Map();
  const topicMap = new Map();

  let totalCorrect = 0;
  let totalIncorrect = 0;
  let totalSkipped = 0;
  let totalTimeAllResponses = 0;
  let totalResponsesCount = 0;

  const longitudinalProgress = [];

  for (let i = 0; i < attempts.length; i++) {
    const att = attempts[i];
    let attCorrect = 0;
    let attIncorrect = 0;
    let attSkipped = 0;
    let attTime = 0;
    let attScore = 0;
    let attMax = 0;

    for (const r of att.responses) {
      const qSubj = r.question.subject || 'General';
      const qTopic = r.question.topic || 'General';
      allSubjectsSet.add(qSubj);

      if (subject && subject !== 'ALL' && qSubj !== subject) {
        continue;
      }

      if (!subjectMap.has(qSubj)) {
        subjectMap.set(qSubj, {
          subject: qSubj,
          correct: 0,
          incorrect: 0,
          skipped: 0,
          totalTime: 0,
          negativeLoss: 0,
          positiveGain: 0,
        });
      }
      const sEntry = subjectMap.get(qSubj);

      const topicKey = `${qSubj}|||${qTopic}`;
      if (!topicMap.has(topicKey)) {
        topicMap.set(topicKey, {
          subject: qSubj,
          topic: qTopic,
          correct: 0,
          incorrect: 0,
          skipped: 0,
          totalTime: 0,
          negativeLoss: 0,
          positiveGain: 0,
          weakQuestionIds: new Set(),
        });
      }
      const tEntry = topicMap.get(topicKey);

      const tSec = Math.max(0, r.time_spent_seconds || 0);
      sEntry.totalTime += tSec;
      tEntry.totalTime += tSec;
      totalTimeAllResponses += tSec;
      totalResponsesCount += 1;

      attTime += tSec;
      attMax += att.positive_marks;

      if (r.selected_option === null || r.selected_option === undefined) {
        sEntry.skipped += 1;
        tEntry.skipped += 1;
        totalSkipped += 1;
        attSkipped += 1;
      } else if (r.is_correct) {
        sEntry.correct += 1;
        tEntry.correct += 1;
        sEntry.positiveGain += att.positive_marks;
        tEntry.positiveGain += att.positive_marks;
        totalCorrect += 1;
        attCorrect += 1;
        attScore += att.positive_marks;
      } else {
        sEntry.incorrect += 1;
        tEntry.incorrect += 1;
        sEntry.negativeLoss += att.negative_marks;
        tEntry.negativeLoss += att.negative_marks;
        tEntry.weakQuestionIds.add(r.question.id);
        totalIncorrect += 1;
        attIncorrect += 1;
        attScore -= att.negative_marks;
      }
    }

    const attAttempted = attCorrect + attIncorrect;
    if (attAttempted > 0 || attSkipped > 0) {
      const acc =
        attAttempted > 0 ? Number(((attCorrect / attAttempted) * 100).toFixed(2)) : 0;
      const scorePct = attMax > 0 ? Number(((attScore / attMax) * 100).toFixed(2)) : 0;
      longitudinalProgress.push({
        attemptId: att.id,
        attemptNumber: longitudinalProgress.length + 1,
        label: `#${longitudinalProgress.length + 1}`,
        date: att.completed_at,
        dateShort: new Date(att.completed_at).toLocaleDateString('en-IN', {
          month: 'short',
          day: 'numeric',
        }),
        quizTitle: att.quiz?.title || 'Quiz',
        score: Number(attScore.toFixed(2)),
        maxScore: Number(attMax.toFixed(2)),
        scorePercentage: scorePct,
        accuracyPercentage: acc,
        totalTimeSeconds: attTime,
      });
    }
  }

  // Group topics under subjects
  const topicsBySubject = new Map();
  const topicEntries = [];
  for (const t of topicMap.values()) {
    const attempted = t.correct + t.incorrect;
    const total = attempted + t.skipped;
    const accuracy = attempted > 0 ? Number(((t.correct / attempted) * 100).toFixed(1)) : 0;
    const avgTimeSeconds = total > 0 ? Number((t.totalTime / total).toFixed(1)) : 0;
    const formatted = {
      subject: t.subject,
      topic: t.topic,
      correct: t.correct,
      incorrect: t.incorrect,
      skipped: t.skipped,
      attempted,
      total,
      accuracy,
      avgTimeSeconds,
      negativeLoss: Number(t.negativeLoss.toFixed(2)),
      positiveGain: Number(t.positiveGain.toFixed(2)),
      weakQuestionIds: Array.from(t.weakQuestionIds),
    };
    topicEntries.push(formatted);
    if (!topicsBySubject.has(t.subject)) topicsBySubject.set(t.subject, []);
    topicsBySubject.get(t.subject).push(formatted);
  }

  const subjectStats = Array.from(subjectMap.values())
    .map((s) => {
      const attempted = s.correct + s.incorrect;
      const total = attempted + s.skipped;
      const accuracy = attempted > 0 ? Number(((s.correct / attempted) * 100).toFixed(1)) : 0;
      const avgTimeSeconds = total > 0 ? Number((s.totalTime / total).toFixed(1)) : 0;
      return {
        subject: s.subject,
        shortSubject: s.subject.length > 22 ? s.subject.slice(0, 20) + '…' : s.subject,
        correct: s.correct,
        incorrect: s.incorrect,
        skipped: s.skipped,
        attempted,
        total,
        accuracy,
        avgTimeSeconds,
        negativeLoss: Number(s.negativeLoss.toFixed(2)),
        positiveGain: Number(s.positiveGain.toFixed(2)),
        topics: (topicsBySubject.get(s.subject) || []).sort((a, b) => a.accuracy - b.accuracy),
      };
    })
    .sort((a, b) => b.total - a.total);

  // Speed vs Accuracy scatter threshold
  const scatterSource =
    subject && subject !== 'ALL' ? topicEntries.filter((t) => t.attempted > 0) : subjectStats.filter((s) => s.attempted > 0);
  const timeThreshold = computeMedian(scatterSource.map((item) => item.avgTimeSeconds));

  const speedAccuracyScatter = scatterSource.map((item) => ({
    name: subject && subject !== 'ALL' ? item.topic : item.subject,
    subject: item.subject,
    topic: item.topic || null,
    avgTimeSeconds: item.avgTimeSeconds,
    accuracy: item.accuracy,
    attempted: item.attempted,
    quadrant: classifyQuadrant(item.avgTimeSeconds, item.accuracy, timeThreshold),
  }));

  const radarData = subjectStats
    .filter((s) => s.attempted > 0)
    .map((s) => ({
      subject: s.shortSubject,
      fullSubject: s.subject,
      accuracy: s.accuracy,
      attempted: s.attempted,
      fullMark: 100,
    }));

  // KPIs
  const totalAttempted = totalCorrect + totalIncorrect;
  const cumulativeAccuracy =
    totalAttempted > 0 ? Number(((totalCorrect / totalAttempted) * 100).toFixed(1)) : 0;
  const avgScore =
    longitudinalProgress.length > 0
      ? Number(
          (
            longitudinalProgress.reduce((sum, a) => sum + a.score, 0) /
            longitudinalProgress.length
          ).toFixed(2)
        )
      : 0;
  const avgScorePct =
    longitudinalProgress.length > 0
      ? Number(
          (
            longitudinalProgress.reduce((sum, a) => sum + a.scorePercentage, 0) /
            longitudinalProgress.length
          ).toFixed(1)
        )
      : 0;
  const avgTimePerQuestion =
    totalResponsesCount > 0
      ? Number((totalTimeAllResponses / totalResponsesCount).toFixed(1))
      : 0;

  const rankedSubjects = subjectStats
    .filter((s) => s.attempted > 0)
    .sort((a, b) => b.accuracy - a.accuracy);

  const strongestSubject = rankedSubjects.length > 0 ? rankedSubjects[0] : null;
  const weakestSubject =
    rankedSubjects.length > 0 ? rankedSubjects[rankedSubjects.length - 1] : null;

  // Weakness diagnostic: accuracy < 60% OR negativeLoss >= 25% of positiveGain
  const weaknesses = topicEntries
    .filter((t) => {
      if (t.attempted === 0) return false;
      const highNegLoss =
        t.negativeLoss > 0 && (t.positiveGain === 0 || t.negativeLoss / t.positiveGain >= 0.25);
      return t.accuracy < 60 || highNegLoss;
    })
    .sort((a, b) => a.accuracy - b.accuracy || b.negativeLoss - a.negativeLoss);

  return {
    availableSubjects: Array.from(allSubjectsSet).sort(),
    kpis: {
      cumulativeAccuracy,
      totalQuestionsAttempted: totalAttempted,
      totalQuestionsEncountered: totalResponsesCount,
      completedAttemptsCount: longitudinalProgress.length,
      averageScore: avgScore,
      averageScorePercentage: avgScorePct,
      averageTimePerQuestion: avgTimePerQuestion,
      strongestSubject: strongestSubject
        ? {
            subject: strongestSubject.subject,
            accuracy: strongestSubject.accuracy,
            attempted: strongestSubject.attempted,
          }
        : null,
      weakestSubject: weakestSubject
        ? {
            subject: weakestSubject.subject,
            accuracy: weakestSubject.accuracy,
            attempted: weakestSubject.attempted,
          }
        : null,
    },
    radarData,
    subjectStats,
    speedAccuracyScatter,
    timeThreshold,
    longitudinalProgress,
    weaknesses,
  };
}

router.get('/dashboard', async (req, res) => {
  try {
    const data = await computeDashboardData(req.user.id, req.query);
    res.json(data);
  } catch (err) {
    console.error('Analytics dashboard error:', err);
    res.status(500).json({ error: 'Failed to compute analytics dashboard.' });
  }
});

// Mistake Bank: incorrect and bookmarked questions across attempts
router.get('/mistakes', async (req, res) => {
  try {
    const { subject, topic, quizId, type = 'all' } = req.query;

    const responses = await prisma.attemptResponse.findMany({
      where: {
        attempt: {
          user_id: req.user.id,
          completed_at: { not: null },
        },
        OR: [{ is_correct: false }, { is_bookmarked: true }],
      },
      orderBy: { attempt: { completed_at: 'desc' } },
      include: {
        attempt: {
          select: {
            id: true,
            completed_at: true,
            quiz: { select: { id: true, title: true } },
          },
        },
        question: true,
      },
    });

    // Deduplicate by question_id while preserving mistake counts & latest context
    const byQuestion = new Map();
    for (const r of responses) {
      const q = r.question;
      if (subject && subject !== 'ALL' && q.subject !== subject) continue;
      if (topic && topic !== 'ALL' && q.topic !== topic) continue;
      if (quizId && quizId !== 'ALL' && q.quiz_id !== Number(quizId)) continue;

      if (!byQuestion.has(q.id)) {
        byQuestion.set(q.id, {
          question_id: q.id,
          quiz_id: q.quiz_id,
          quiz_title: r.attempt.quiz?.title || 'Quiz',
          subject: q.subject,
          topic: q.topic,
          difficulty: q.difficulty,
          question_text: q.question_text,
          options: q.options,
          correct_options: parseCorrectOptions(q.correct_option),
          explanation: q.explanation,
          question_image: q.question_image,
          explanation_image: q.explanation_image,
          exam_tag: q.exam_tag,
          last_attempt_id: r.attempt.id,
          last_selected_option: r.selected_option,
          last_is_correct: r.is_correct,
          is_bookmarked: r.is_bookmarked,
          mistake_count: r.is_correct === false ? 1 : 0,
          last_seen_at: r.attempt.completed_at,
        });
      } else {
        const entry = byQuestion.get(q.id);
        if (r.is_correct === false) entry.mistake_count += 1;
        if (r.is_bookmarked) entry.is_bookmarked = true;
      }
    }

    let items = Array.from(byQuestion.values());
    if (type === 'incorrect') {
      items = items.filter((item) => item.mistake_count > 0);
    } else if (type === 'bookmarked') {
      items = items.filter((item) => item.is_bookmarked);
    }

    const subjects = [...new Set(items.map((i) => i.subject))].sort();
    const topics = [...new Set(items.map((i) => i.topic))].sort();

    res.json({ items, subjects, topics });
  } catch (err) {
    console.error('Mistake bank error:', err);
    res.status(500).json({ error: 'Failed to load mistake bank.' });
  }
});

// CSV Export of Attempt Histories & Subject Performance Summary
router.get('/export/csv', async (req, res) => {
  try {
    const data = await computeDashboardData(req.user.id, req.query);
    const escCsv = (val) => {
      const s = String(val ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const lines = [];
    lines.push('=== SUBJECT PERFORMANCE SUMMARY ===');
    lines.push(
      'Subject,Correct,Incorrect,Skipped,Attempted,Total,Accuracy (%),Avg Time/Question (s),Negative Marks Lost'
    );
    for (const s of data.subjectStats) {
      lines.push(
        [
          escCsv(s.subject),
          s.correct,
          s.incorrect,
          s.skipped,
          s.attempted,
          s.total,
          s.accuracy,
          s.avgTimeSeconds,
          s.negativeLoss,
        ].join(',')
      );
    }

    lines.push('');
    lines.push('=== ATTEMPT HISTORY ===');
    lines.push(
      'Attempt #,Date,Quiz,Score,Max Score,Score (%),Accuracy (%),Total Time (s)'
    );
    for (const a of data.longitudinalProgress) {
      lines.push(
        [
          a.attemptNumber,
          escCsv(new Date(a.date).toISOString()),
          escCsv(a.quizTitle),
          a.score,
          a.maxScore,
          a.scorePercentage,
          a.accuracyPercentage,
          a.totalTimeSeconds,
        ].join(',')
      );
    }

    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="quiz-analytics-report.csv"');
    res.send(csv);
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'Failed to export CSV.' });
  }
});

module.exports = router;
