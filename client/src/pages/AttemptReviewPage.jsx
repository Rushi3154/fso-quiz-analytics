import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Clock,
  Printer,
  BarChart3,
  Shuffle,
  HelpCircle,
  AlertOctagon,
} from 'lucide-react';
import { apiFetch, formatDuration, OPTION_LETTERS } from '../lib/api';
import { PersonalNoteBox, ReportErrorModal } from '../components/QuestionHelpers';

export default function AttemptReviewPage({ onAttemptChanged }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(null);
  const [guessIds, setGuessIds] = useState(() => new Set());
  const [notes, setNotes] = useState({});
  const [reportingQ, setReportingQ] = useState(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'incorrect' | 'correct' | 'skipped' | 'bookmarked' | 'guess'
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [launchingRetry, setLaunchingRetry] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [data, guessRes, noteRes] = await Promise.all([
          apiFetch(`/api/attempts/${id}`),
          apiFetch(`/api/extras/guesses/${id}`).catch(() => ({ questionIds: [] })),
          apiFetch('/api/extras/notes').catch(() => ({ notes: {} })),
        ]);
        setAttempt(data.attempt);
        setGuessIds(new Set((guessRes.questionIds || []).map(Number)));
        setNotes(noteRes.notes || {});
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const subjects = useMemo(() => {
    if (!attempt) return [];
    return [...new Set(attempt.responses.map((r) => r.question.subject))];
  }, [attempt]);

  const filteredResponses = useMemo(() => {
    if (!attempt) return [];
    return attempt.responses.filter((r) => {
      if (subjectFilter !== 'ALL' && r.question.subject !== subjectFilter) return false;
      if (filter === 'correct') return r.is_correct === true;
      if (filter === 'incorrect') return r.is_correct === false;
      if (filter === 'skipped') return r.selected_option === null;
      if (filter === 'bookmarked') return r.is_bookmarked;
      if (filter === 'guess') return guessIds.has(r.question_id);
      return true;
    });
  }, [attempt, filter, subjectFilter, guessIds]);

  const toggleBookmark = async (resp) => {
    const nextVal = !resp.is_bookmarked;
    setAttempt((prev) => ({
      ...prev,
      responses: prev.responses.map((r) =>
        r.id === resp.id ? { ...r, is_bookmarked: nextVal } : r
      ),
    }));
    await apiFetch(`/api/attempts/${attempt.id}/bookmark`, {
      method: 'POST',
      body: JSON.stringify({ questionId: resp.question_id, isBookmarked: nextVal }),
    });
  };

  const incorrectQuestionIds = useMemo(() => {
    if (!attempt) return [];
    return attempt.responses
      .filter((r) => r.is_correct === false)
      .map((r) => r.question_id);
  }, [attempt]);

  const handlePracticeMissed = async () => {
    if (incorrectQuestionIds.length === 0) return;
    setLaunchingRetry(true);
    try {
      const res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: JSON.stringify({
          questionIds: incorrectQuestionIds,
          customTitle: `[Drill] Mistake Bank — Retry (${attempt.quiz?.title || 'Quiz'})`,
          mode: 'practice',
          shuffle: true,
        }),
      });
      onAttemptChanged?.();
      navigate(`/attempt/${res.attemptId}`);
    } finally {
      setLaunchingRetry(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm">Loading review…</div>;
  }

  if (!attempt) {
    return <div className="mx-auto max-w-5xl px-4 py-12 text-center">Attempt not found.</div>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/history"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Attempts
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {incorrectQuestionIds.length > 0 && (
            <button
              type="button"
              disabled={launchingRetry}
              onClick={handlePracticeMissed}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {launchingRetry
                ? 'Starting…'
                : `Practice ${incorrectQuestionIds.length} Mistake${
                    incorrectQuestionIds.length === 1 ? '' : 's'
                  }`}
            </button>
          )}
          <Link
            to="/analytics"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <BarChart3 className="h-3.5 w-3.5 text-indigo-600" /> View Analytics
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              Completed Attempt Review
            </span>
            <h1 className="mt-2 text-xl font-bold">{attempt.quiz?.title}</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {attempt.user?.username ? (
                <>
                  Candidate: <strong className="text-slate-700 dark:text-slate-200">{attempt.user.username}</strong> ·{' '}
                </>
              ) : null}
              Completed {new Date(attempt.completed_at).toLocaleString()} · Marking: +
              {attempt.positive_marks} / -{attempt.negative_marks}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono text-3xl font-bold text-indigo-600 dark:text-indigo-400">
              {attempt.total_score} <span className="text-base text-slate-400">/ {attempt.max_score}</span>
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Accuracy: {attempt.accuracy_percentage}%
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
              {attempt.correct_count}
            </div>
            <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Correct</div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900 dark:bg-rose-950/30">
            <div className="font-mono text-xl font-bold text-rose-700 dark:text-rose-400">
              {attempt.incorrect_count}
            </div>
            <div className="text-xs font-medium text-rose-800 dark:text-rose-300">Incorrect</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
            <div className="font-mono text-xl font-bold text-slate-700 dark:text-slate-200">
              {attempt.skipped_count}
            </div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Skipped</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
            <div className="font-mono text-xl font-bold text-slate-800 dark:text-slate-100">
              {formatDuration(attempt.total_time_seconds)}
            </div>
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Total Time</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'All'],
            ['incorrect', 'Incorrect'],
            ['correct', 'Correct'],
            ['skipped', 'Skipped'],
            ['bookmarked', 'Bookmarked'],
            ...(guessIds.size > 0 ? [['guess', `50/50 Guess (${guessIds.size})`]] : []),
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                filter === key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Breakdown List */}
      <div className="space-y-4">
        {filteredResponses.map((resp) => {
          const q = resp.question;
          const status =
            resp.selected_option === null
              ? 'skipped'
              : resp.is_correct
              ? 'correct'
              : 'incorrect';

          return (
            <article
              key={resp.id}
              className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-500">
                    Q#{resp.order_index + 1}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                    {q.subject}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {q.topic}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> {resp.time_spent_seconds}s
                  </span>

                  {guessIds.has(resp.question_id) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                      <HelpCircle className="h-3.5 w-3.5" /> 50/50 Guess
                    </span>
                  )}

                  {status === 'correct' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                    </span>
                  )}
                  {status === 'incorrect' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      <XCircle className="h-3.5 w-3.5" /> Incorrect
                    </span>
                  )}
                  {status === 'skipped' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <MinusCircle className="h-3.5 w-3.5" /> Skipped
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleBookmark(resp)}
                    className={`no-print rounded-lg border p-1.5 ${
                      resp.is_bookmarked
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                        : 'border-slate-200 text-slate-400 hover:text-slate-700 dark:border-slate-700'
                    }`}
                    title="Toggle Bookmark for Mistake Bank"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportingQ(q)}
                    title="Report typo or wrong answer key"
                    className="no-print rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700"
                  >
                    <AlertOctagon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="mb-4 whitespace-pre-wrap text-sm font-medium leading-relaxed">
                {q.question_text}
              </div>

              {q.question_image && (
                <div className="mb-4 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700">
                  <img src={q.question_image} alt="Question" className="mx-auto max-h-64" />
                </div>
              )}

              <div className="space-y-2">
                {q.options.map((opt, idx) => {
                  const isCorrectOpt = q.correct_options?.includes(idx);
                  const isChosen = resp.selected_option === idx;

                  let cls = 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40';
                  if (isCorrectOpt) {
                    cls =
                      'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200';
                  } else if (isChosen && !isCorrectOpt) {
                    cls =
                      'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-600 dark:bg-rose-950/40 dark:text-rose-200';
                  }

                  return (
                    <div
                      key={idx}
                      className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${cls}`}
                    >
                      <div>
                        <strong className="mr-2">{OPTION_LETTERS[idx]}.</strong>
                        <span className="whitespace-pre-wrap">{opt}</span>
                      </div>
                      <span className="shrink-0 font-semibold">
                        {isCorrectOpt ? '✓ Correct' : isChosen ? '✗ Your choice' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>

              {(q.explanation || q.explanation_image) && (
                <div className="mt-4 rounded-xl border-l-4 border-indigo-500 bg-indigo-50/60 p-4 text-xs leading-relaxed dark:bg-indigo-950/30">
                  <div className="mb-1 font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Explanation
                  </div>
                  <div className="whitespace-pre-wrap">{q.explanation}</div>
                  {q.explanation_image && (
                    <div className="mt-2 rounded-lg bg-white p-2">
                      <img
                        src={q.explanation_image}
                        alt="Explanation diagram"
                        className="mx-auto max-h-64"
                      />
                    </div>
                  )}
                </div>
              )}

              <PersonalNoteBox
                questionId={resp.question_id}
                initialNote={notes[String(resp.question_id)] || ''}
                onSaved={(qId, val) =>
                  setNotes((prev) => {
                    const next = { ...prev };
                    if (val) next[qId] = val;
                    else delete next[qId];
                    return next;
                  })
                }
              />
            </article>
          );
        })}
      </div>

      {reportingQ && (
        <ReportErrorModal question={reportingQ} onClose={() => setReportingQ(null)} />
      )}
    </div>
  );
}
