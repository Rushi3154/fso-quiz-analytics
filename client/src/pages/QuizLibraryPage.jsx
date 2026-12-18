import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Play,
  Tags,
  Layers,
  CheckCircle2,
  Trash2,
  BookOpen,
  Flame,
  Target,
  AlertTriangle,
  Shuffle,
  CalendarClock,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import ImportQuizModal from '../components/ImportQuizModal';
import BulkTopicModal from '../components/BulkTopicModal';

const DAILY_GOAL_KEY = 'fso_daily_question_goal';

function toLocalDateKey(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function computeStreakAndToday(attempts) {
  const today = new Date();
  const todayKey = toLocalDateKey(today);
  const byDay = new Map();

  for (const att of attempts) {
    if (!att.completed_at) continue;
    const key = toLocalDateKey(att.completed_at);
    if (!key) continue;
    const answered = (att.correct_count || 0) + (att.incorrect_count || 0);
    byDay.set(key, (byDay.get(key) || 0) + answered);
  }

  const todayQuestions = byDay.get(todayKey) || 0;

  let streak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Allow streak to stay alive if user hasn't completed a quiz yet today, starting from yesterday
  if (!byDay.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (byDay.has(toLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { todayQuestions, streak };
}

export default function QuizLibraryPage({ onAttemptChanged }) {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState([]);
  const [completedAttempts, setCompletedAttempts] = useState([]);
  const [mistakeCounts, setMistakeCounts] = useState({ active: 0, incorrect: 0, revised: 0 });
  const [mistakeItems, setMistakeItems] = useState([]);
  const [examDate, setExamDate] = useState('');
  const [dailyGoal, setDailyGoal] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(DAILY_GOAL_KEY));
      return Number.isFinite(saved) && saved >= 5 ? saved : 50;
    } catch {
      return 50;
    }
  });
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(dailyGoal));
  const [launchingWeak, setLaunchingWeak] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState(null);
  const [banner, setBanner] = useState('');

  const loadQuizzes = async () => {
    setLoading(true);
    try {
      const [quizRes, attemptsRes, mistakesRes, trackerRes] = await Promise.all([
        apiFetch('/api/quizzes'),
        apiFetch('/api/attempts?status=completed').catch(() => ({ attempts: [] })),
        apiFetch('/api/analytics/mistakes?type=incorrect').catch(() => ({
          items: [],
          counts: { active: 0, incorrect: 0, revised: 0 },
        })),
        apiFetch('/api/fso-tracker').catch(() => ({ state: null })),
      ]);
      setQuizzes(quizRes.quizzes || []);
      setCompletedAttempts(attemptsRes.attempts || []);
      setMistakeItems(mistakesRes.items || []);
      setMistakeCounts(mistakesRes.counts || { active: 0, incorrect: 0, revised: 0 });
      setExamDate(trackerRes?.state?.settings?.examDate || '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  const { todayQuestions, streak } = useMemo(
    () => computeStreakAndToday(completedAttempts),
    [completedAttempts]
  );

  const goalPercent = Math.min(100, Math.round((todayQuestions / Math.max(1, dailyGoal)) * 100));

  const examDaysLeft = useMemo(() => {
    if (!examDate) return null;
    const target = new Date(`${examDate}T00:00:00`);
    if (Number.isNaN(target.getTime())) return null;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.ceil((target.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000));
  }, [examDate]);

  const saveGoal = () => {
    const parsed = Math.max(5, Math.min(500, Math.round(Number(goalDraft) || 50)));
    setDailyGoal(parsed);
    setGoalDraft(String(parsed));
    setEditingGoal(false);
    try {
      localStorage.setItem(DAILY_GOAL_KEY, String(parsed));
    } catch {
      // Ignore storage failures
    }
  };

  const handleQuickWeakPractice = async () => {
    if (mistakeItems.length === 0) return;
    setLaunchingWeak(true);
    try {
      const res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: JSON.stringify({
          questionIds: mistakeItems.map((i) => i.question_id),
          customTitle: '[Drill] Mistake Bank — Weakest 20',
          mode: 'practice',
          shuffle: true,
          limit: Math.min(20, mistakeItems.length),
        }),
      });
      onAttemptChanged?.();
      navigate(`/attempt/${res.attemptId}`);
    } finally {
      setLaunchingWeak(false);
    }
  };

  const handleDeleteQuiz = async (quiz) => {
    if (!window.confirm(`Delete "${quiz.title}" and all its questions?`)) return;
    await apiFetch(`/api/quizzes/${quiz.id}`, { method: 'DELETE' });
    loadQuizzes();
  };

  const totalQuestions = quizzes.reduce((acc, q) => acc + (q.question_count || 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quiz Library</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {quizzes.length} question bank{quizzes.length === 1 ? '' : 's'} ·{' '}
            {totalQuestions.toLocaleString()} total questions ready for practice or timed exams
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Import / Add Quiz
        </button>
      </div>

      {/* Daily Streak, Goal, Exam Countdown & Quick Mistake Drill Row */}
      {!loading && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Exam Countdown Card */}
          <Link
            to="/fso-tracker"
            className="flex items-center gap-3.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-indigo-900/50 dark:bg-indigo-950/20"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white dark:bg-[#8bbb9b] dark:text-[#171d19]">
              <CalendarClock className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                FSO Exam Countdown
              </div>
              {examDaysLeft !== null ? (
                <>
                  <div className="text-2xl font-bold tracking-tight text-indigo-800 dark:text-[#8bbb9b]">
                    {examDaysLeft > 0
                      ? `${examDaysLeft} day${examDaysLeft === 1 ? '' : 's'}`
                      : examDaysLeft === 0
                      ? 'Today!'
                      : 'Passed'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Target: {examDate}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-bold text-slate-800 dark:text-white">
                    Set Exam Date
                  </div>
                  <div className="text-[11px] text-indigo-700 dark:text-[#8bbb9b]">
                    Open FSO Tracker →
                  </div>
                </>
              )}
            </div>
          </Link>
          {/* Streak Card */}
          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Flame className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Study Streak
              </div>
              <div className="text-2xl font-bold tracking-tight">
                {streak} <span className="text-sm font-semibold text-slate-500">day{streak === 1 ? '' : 's'}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                {streak > 0 ? 'Keep going today!' : 'Complete a quiz to start your streak'}
              </div>
            </div>
          </div>

          {/* Daily Goal Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Target className="h-4 w-4 text-indigo-600 dark:text-[#8bbb9b]" />
                <span>Today&apos;s Goal</span>
              </div>
              {editingGoal ? (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && saveGoal()}
                    className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={saveGoal}
                    className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setGoalDraft(String(dailyGoal));
                    setEditingGoal(true);
                  }}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline dark:text-[#8bbb9b]"
                >
                  Edit Goal
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-bold">
                {todayQuestions}{' '}
                <span className="text-xs font-semibold text-slate-500">/ {dailyGoal} Qs</span>
              </span>
              <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-[#8bbb9b]">
                {goalPercent}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  goalPercent >= 100 ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-[#8bbb9b]'
                }`}
                style={{ width: `${goalPercent}%` }}
              />
            </div>
          </div>

          {/* Quick Mistake Practice Card */}
          <div className="flex flex-col justify-between rounded-2xl border border-rose-200/80 bg-rose-50/50 p-4 shadow-xs dark:border-rose-900/50 dark:bg-rose-950/20">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Mistake Bank
                </div>
                <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                  {mistakeCounts.incorrect} pending · {mistakeCounts.revised} revisioned
                </div>
              </div>
              <Link
                to="/mistakes"
                className="text-[11px] font-semibold text-rose-700 hover:underline dark:text-rose-300"
              >
                Open →
              </Link>
            </div>
            <button
              type="button"
              disabled={mistakeItems.length === 0 || launchingWeak}
              onClick={handleQuickWeakPractice}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {launchingWeak
                ? 'Starting Drill…'
                : mistakeItems.length === 0
                ? 'All Caught Up!'
                : `Practice Weakest ${Math.min(20, mistakeItems.length)} Questions`}
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <h3 className="text-base font-semibold">No quizzes found</h3>
          <p className="mt-1 text-sm text-slate-500">
            Import an HTML/JSON quiz file or create one manually to begin.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    <Layers className="h-3.5 w-3.5" />
                    {quiz.question_count.toLocaleString()} Questions
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    +{quiz.positive_marks} / -{quiz.negative_marks}
                  </span>
                </div>

                <h2 className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                  {quiz.title}
                </h2>
                {quiz.description && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {quiz.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {quiz.subjects.slice(0, 4).map((s) => (
                    <span
                      key={s.subject}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {s.subject} ({s.count})
                    </span>
                  ))}
                  {quiz.subjects.length > 4 && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800">
                      +{quiz.subjects.length - 4} more
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                {quiz.latest_attempt && (
                  <div className="mb-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      Last Accuracy: <strong>{quiz.latest_attempt.accuracy_percentage}%</strong> (
                      {quiz.user_attempt_count} attempt{quiz.user_attempt_count === 1 ? '' : 's'})
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Link
                    to={`/quiz/${quiz.id}/setup`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Configure & Start
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditingQuiz(quiz)}
                    title="Bulk Edit Subjects & Topics"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Tags className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuiz(quiz)}
                    title="Delete Quiz"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportQuizModal
          onClose={() => setShowImport(false)}
          onSuccess={(res) => {
            setBanner(
              `Successfully added "${res.quiz?.title}"${
                res.importedCount ? ` (${res.importedCount} questions)` : ''
              }.`
            );
            loadQuizzes();
          }}
        />
      )}

      {editingQuiz && (
        <BulkTopicModal
          quiz={editingQuiz}
          onClose={() => setEditingQuiz(null)}
          onUpdated={loadQuizzes}
        />
      )}
    </div>
  );
}
