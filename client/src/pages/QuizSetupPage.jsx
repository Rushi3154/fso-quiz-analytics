import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { ArrowLeft, Play, Clock, Award, Shuffle, CheckSquare } from 'lucide-react';
import { apiFetch } from '../lib/api';

const MARKING_PRESETS = [
  { label: '+1 / -0.25 (Standard Negative)', pos: 1, neg: 0.25 },
  { label: '+1 / 0 (No Negative)', pos: 1, neg: 0 },
  { label: '+2 / -0.5', pos: 2, neg: 0.5 },
  { label: '+2 / -0.25', pos: 2, neg: 0.25 },
  { label: 'Custom', pos: null, neg: null },
];

export default function QuizSetupPage({ onAttemptStarted }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  // Configuration state
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState(0); // 'ALL' | 'CUSTOM' | number (0-based 50-Q set index)
  const [customStart, setCustomStart] = useState(1);
  const [customEnd, setCustomEnd] = useState(50);
  const [shuffle, setShuffle] = useState(false);
  const [mode, setMode] = useState('exam'); // 'exam' | 'practice'
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timerMinutes, setTimerMinutes] = useState(30);
  const [markingPresetIdx, setMarkingPresetIdx] = useState(0);
  const [positiveMarks, setPositiveMarks] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0.25);

  useEffect(() => {
    (async () => {
      try {
        const data = await apiFetch(`/api/quizzes/${id}`);
        setQuiz(data.quiz);

        const paramSubj = searchParams.get('subject');
        if (paramSubj && data.quiz.subjects.some((s) => s.subject === paramSubj)) {
          setSelectedSubjects([paramSubj]);
        } else if (data.quiz.subjects.length > 0) {
          setSelectedSubjects([data.quiz.subjects[0].subject]);
        }

        setPositiveMarks(data.quiz.positive_marks ?? 1);
        setNegativeMarks(data.quiz.negative_marks ?? 0.25);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, searchParams]);

  const availableTopics = useMemo(() => {
    if (!quiz) return [];
    const activeSubjects =
      selectedSubjects.length > 0
        ? quiz.subjects.filter((s) => selectedSubjects.includes(s.subject))
        : quiz.subjects;
    return activeSubjects.flatMap((s) =>
      s.topics.map((t) => ({ ...t, subject: s.subject }))
    );
  }, [quiz, selectedSubjects]);

  const matchingCount = useMemo(() => {
    if (!quiz) return 0;
    if (selectedTopics.length > 0) {
      return availableTopics
        .filter((t) => selectedTopics.includes(t.topic))
        .reduce((sum, t) => sum + t.count, 0);
    }
    if (selectedSubjects.length > 0) {
      return quiz.subjects
        .filter((s) => selectedSubjects.includes(s.subject))
        .reduce((sum, s) => sum + s.count, 0);
    }
    return quiz.question_count;
  }, [quiz, selectedSubjects, selectedTopics, availableTopics]);

  const batches = useMemo(() => {
    if (matchingCount <= 50) return [];
    const totalBatches = Math.ceil(matchingCount / 50);
    return Array.from({ length: totalBatches }, (_, b) => {
      const start = b * 50 + 1;
      const end = Math.min((b + 1) * 50, matchingCount);
      return { index: b, start, end };
    });
  }, [matchingCount]);

  // Keep selectedBatch valid when filters change
  useEffect(() => {
    if (!quiz || matchingCount === 0) return;
    if (matchingCount <= 50 && typeof selectedBatch === 'number') {
      setSelectedBatch('ALL');
    } else if (
      typeof selectedBatch === 'number' &&
      selectedBatch >= Math.ceil(matchingCount / 50)
    ) {
      setSelectedBatch(0);
    }
    setCustomEnd((prev) => Math.min(Math.max(1, prev), Math.max(1, matchingCount)));
  }, [quiz, matchingCount, selectedBatch]);

  const toggleSubject = (subj) => {
    setSelectedTopics([]);
    setSelectedBatch(0);
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const toggleTopic = (topic) => {
    setSelectedBatch(0);
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handlePresetChange = (idx) => {
    setMarkingPresetIdx(idx);
    const p = MARKING_PRESETS[idx];
    if (p.pos !== null) {
      setPositiveMarks(p.pos);
      setNegativeMarks(p.neg);
    }
  };

  const handleStart = async (e) => {
    e.preventDefault();
    setError('');
    setStarting(true);
    try {
      let rangeStart = null;
      let rangeEnd = null;
      if (typeof selectedBatch === 'number' && batches[selectedBatch]) {
        rangeStart = batches[selectedBatch].start;
        rangeEnd = batches[selectedBatch].end;
      } else if (selectedBatch === 'CUSTOM') {
        const s = Math.max(1, Math.min(matchingCount, Number(customStart) || 1));
        const end = Math.max(s, Math.min(matchingCount, Number(customEnd) || matchingCount));
        rangeStart = s;
        rangeEnd = end;
      }

      const res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: JSON.stringify({
          quizId: Number(id),
          subjects: selectedSubjects,
          topics: selectedTopics,
          limit: null,
          rangeStart,
          rangeEnd,
          shuffle,
          mode,
          positiveMarks: Number(positiveMarks),
          negativeMarks: Number(negativeMarks),
          timeLimitSeconds: timerEnabled ? Math.max(1, Number(timerMinutes)) * 60 : null,
        }),
      });
      onAttemptStarted?.();
      navigate(`/attempt/${res.attemptId}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm">Loading quiz…</div>;
  }

  if (!quiz) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <p className="text-rose-600">{error || 'Quiz not found'}</p>
        <Link to="/" className="mt-4 inline-block text-sm text-indigo-600 underline">
          Back to Library
        </Link>
      </div>
    );
  }

  const selectedCountLabel =
    selectedBatch === 'ALL' || matchingCount <= 50
      ? matchingCount
      : selectedBatch === 'CUSTOM'
      ? Math.max(
          1,
          Math.min(matchingCount, Number(customEnd) || matchingCount) -
            Math.max(1, Number(customStart) || 1) +
            1
        )
      : batches[selectedBatch]
      ? batches[selectedBatch].end - batches[selectedBatch].start + 1
      : matchingCount;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        to="/"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Quiz Library
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-700 dark:bg-slate-900 sm:p-8">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{quiz.title}</h1>
        {quiz.description && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{quiz.description}</p>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleStart} className="mt-6 space-y-6">
          {/* Subject Filter */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                1. Filter by Subject ({selectedSubjects.length || 'All'} selected)
              </label>
              <button
                type="button"
                onClick={() => {
                  setSelectedSubjects([]);
                  setSelectedTopics([]);
                  setSelectedBatch(0);
                }}
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
              >
                Select All Subjects
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {quiz.subjects.map((s) => {
                const active = selectedSubjects.includes(s.subject);
                return (
                  <button
                    key={s.subject}
                    type="button"
                    onClick={() => toggleSubject(s.subject)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-[#8bbb9b] dark:bg-[#8bbb9b] dark:text-[#171d19]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {s.subject} ({s.count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topic Filter */}
          {availableTopics.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  2. Narrow by Topic / Chapter (Optional)
                </label>
                {selectedTopics.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopics([])}
                    className="text-xs font-semibold text-slate-500 hover:underline"
                  >
                    Clear topics
                  </button>
                )}
              </div>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-950/40">
                {availableTopics.map((t) => {
                  const active = selectedTopics.includes(t.topic);
                  return (
                    <button
                      key={`${t.subject}-${t.topic}`}
                      type="button"
                      onClick={() => toggleTopic(t.topic)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-[#8bbb9b] dark:bg-indigo-950 dark:text-[#8bbb9b]'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {t.topic} ({t.count})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 50-Question Sequential Sets */}
          <div>
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              3. Select 50-Question Set or Full Test ({matchingCount.toLocaleString()} Matching)
            </label>
            <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-950/30">
              <button
                type="button"
                onClick={() => setSelectedBatch('ALL')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                  selectedBatch === 'ALL'
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#8bbb9b] dark:bg-[#8bbb9b] dark:text-[#171d19]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Full Test ({matchingCount} Qs)
              </button>

              {batches.map((b) => (
                <button
                  key={b.index}
                  type="button"
                  onClick={() => setSelectedBatch(b.index)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                    selectedBatch === b.index
                      ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#8bbb9b] dark:bg-[#8bbb9b] dark:text-[#171d19]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Set {b.index + 1}: Q {b.start}–{b.end}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setSelectedBatch('CUSTOM')}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                  selectedBatch === 'CUSTOM'
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-[#8bbb9b] dark:bg-[#8bbb9b] dark:text-[#171d19]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                Custom Range
              </button>
            </div>

            {selectedBatch === 'CUSTOM' && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-2 font-medium">
                  From Q#
                  <input
                    type="number"
                    min={1}
                    max={matchingCount}
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="flex items-center gap-2 font-medium">
                  To Q#
                  <input
                    type="number"
                    min={1}
                    max={matchingCount}
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Mode & Marking */}
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                4. Quiz Mode
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('exam')}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    mode === 'exam'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:border-[#8bbb9b] dark:bg-indigo-950/60'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-bold">Exam Mode</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Evaluate & show answers after submission
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('practice')}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    mode === 'practice'
                      ? 'border-indigo-600 bg-indigo-50/70 dark:border-[#8bbb9b] dark:bg-indigo-950/60'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-bold">Practice Mode</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Instant check & explanation feedback
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <Award className="h-3.5 w-3.5" /> 5. Marking Scheme
              </label>
              <select
                value={markingPresetIdx}
                onChange={(e) => handlePresetChange(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {MARKING_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
              {markingPresetIdx === 4 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-slate-500">Correct (+)</label>
                    <input
                      type="number"
                      step="0.25"
                      value={positiveMarks}
                      onChange={(e) => setPositiveMarks(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-500">Incorrect (-)</label>
                    <input
                      type="number"
                      step="0.25"
                      value={negativeMarks}
                      onChange={(e) => setNegativeMarks(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Timer & Shuffle */}
          <div className="flex flex-wrap items-center gap-6 border-t border-slate-200 pt-5 dark:border-slate-700">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={timerEnabled}
                onChange={(e) => setTimerEnabled(e.target.checked)}
              />
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <span>Countdown timer</span>
              {timerEnabled && (
                <>
                  <input
                    type="number"
                    min={1}
                    max={300}
                    value={timerMinutes}
                    onChange={(e) => setTimerMinutes(e.target.value)}
                    className="ml-1 w-20 rounded-lg border border-slate-300 px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                  <span className="text-xs text-slate-500">min</span>
                </>
              )}
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={shuffle}
                onChange={(e) => setShuffle(e.target.checked)}
              />
              <Shuffle className="h-3.5 w-3.5 text-slate-400" />
              <span>Shuffle question order</span>
            </label>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 pt-5 dark:border-slate-700">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <CheckSquare className="h-4 w-4 text-emerald-600 dark:text-[#8bbb9b]" />
              <span>Tap-to-next (500ms) & auto-save active</span>
            </div>
            <button
              type="submit"
              disabled={starting || matchingCount === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#8bbb9b] dark:text-[#171d19] dark:hover:bg-[#a8cdb2]"
            >
              <Play className="h-4 w-4" />
              {starting ? 'Starting Attempt…' : `Start Quiz (${selectedCountLabel} Qs)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
