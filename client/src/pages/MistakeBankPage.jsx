import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  FolderKanban,
  List,
  Play,
  Shuffle,
  Sparkles,
  Printer,
  Clock,
  AlertOctagon,
} from 'lucide-react';
import { apiFetch, OPTION_LETTERS } from '../lib/api';
import { PersonalNoteBox, ReportErrorModal } from '../components/QuestionHelpers';

const LIMIT_PRESETS = [10, 20, 30, 50, 'ALL'];

export default function MistakeBankPage({ onAttemptChanged }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [topics, setTopics] = useState([]);
  const [topicBreakdown, setTopicBreakdown] = useState([]);
  const [counts, setCounts] = useState({
    active: 0,
    incorrect: 0,
    due: 0,
    halfRevised: 0,
    bookmarked: 0,
    revised: 0,
  });
  const [notes, setNotes] = useState({});
  const [reportingQ, setReportingQ] = useState(null);

  const [subject, setSubject] = useState('ALL');
  const [topic, setTopic] = useState('ALL');
  const [type, setType] = useState('all'); // 'all' | 'incorrect' | 'bookmarked' | 'revised'
  const [viewMode, setViewMode] = useState('topics'); // 'topics' | 'list'

  // Re-test launcher preferences
  const [questionLimit, setQuestionLimit] = useState(20); // number | 'ALL'
  const [customLimitInput, setCustomLimitInput] = useState('20');
  const [shuffle, setShuffle] = useState(true);
  const [retestMode, setRetestMode] = useState('practice'); // 'practice' | 'exam'

  const [loading, setLoading] = useState(true);
  const [launchingKey, setLaunchingKey] = useState('');

  const loadMistakes = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ subject, topic, type });
      const [data, noteRes] = await Promise.all([
        apiFetch(`/api/analytics/mistakes?${params}`),
        apiFetch('/api/extras/notes').catch(() => ({ notes: {} })),
      ]);
      setItems(data.items || []);
      setSubjects(data.subjects || []);
      setTopics(data.topics || []);
      setTopicBreakdown(data.topicBreakdown || []);
      setCounts(
        data.counts || { active: 0, incorrect: 0, due: 0, halfRevised: 0, bookmarked: 0, revised: 0 }
      );
      setNotes(noteRes.notes || {});
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMistakes();
  }, [subject, topic, type]);

  const effectiveLimit = useMemo(() => {
    if (questionLimit === 'ALL') return null;
    const n = Number(questionLimit);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
  }, [questionLimit]);

  const handlePresetClick = (preset) => {
    setQuestionLimit(preset);
    setCustomLimitInput(preset === 'ALL' ? '' : String(preset));
  };

  const handleCustomLimitChange = (val) => {
    const clean = val.replace(/\D/g, '');
    setCustomLimitInput(clean);
    if (!clean) {
      setQuestionLimit('ALL');
    } else {
      const num = Math.max(1, Number(clean));
      setQuestionLimit(num);
    }
  };

  const launchDrill = async (poolItems, label, key = 'main') => {
    if (!poolItems || poolItems.length === 0) return;
    setLaunchingKey(key);
    try {
      const qIds = poolItems.map((i) => i.question_id);
      const res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: JSON.stringify({
          questionIds: qIds,
          customTitle: label,
          mode: retestMode,
          shuffle,
          ...(effectiveLimit ? { limit: effectiveLimit } : {}),
        }),
      });
      onAttemptChanged?.();
      navigate(`/attempt/${res.attemptId}`);
    } finally {
      setLaunchingKey('');
    }
  };

  const handleRetestFiltered = () => {
    const label =
      topic !== 'ALL'
        ? `[Drill] Mistake Bank — ${topic}`
        : subject !== 'ALL'
        ? `[Drill] Mistake Bank — ${subject}`
        : type === 'revised'
        ? '[Drill] Revisioned Questions Practice'
        : '[Drill] Mistake Bank Re-test';
    launchDrill(items, label, 'main');
  };

  const handleRetestTopic = (grp) => {
    const topicItems = items.filter(
      (i) => i.subject === grp.subject && i.topic === grp.topic
    );
    const label = `[Drill] Mistake Bank — ${grp.topic}`;
    launchDrill(topicItems, label, `${grp.subject}|||${grp.topic}`);
  };

  const mainLaunchCount = effectiveLimit ? Math.min(effectiveLimit, items.length) : items.length;

  const groupedBySubject = useMemo(() => {
    const map = new Map();
    for (const grp of topicBreakdown) {
      if (grp.displayCount === 0 && type !== 'revised') continue;
      if (grp.displayCount === 0 && type === 'revised') continue;
      if (!map.has(grp.subject)) map.set(grp.subject, []);
      map.get(grp.subject).push(grp);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const sumA = a[1].reduce((s, g) => s + g.displayCount, 0);
      const sumB = b[1].reduce((s, g) => s + g.displayCount, 0);
      return sumB - sumA;
    });
  }, [topicBreakdown, type]);

  const tabs = [
    { id: 'all', label: 'Active Mistakes', count: counts.active },
    { id: 'incorrect', label: 'Pending / Retry', count: counts.incorrect },
    ...(counts.due > 0 ? [{ id: 'due', label: 'Due (7d)', count: counts.due }] : []),
    { id: 'bookmarked', label: 'Bookmarked', count: counts.bookmarked },
    { id: 'revised', label: 'Mastered', count: counts.revised },
  ];

  const handlePrintSheet = () => {
    setViewMode('list');
    setTimeout(() => window.print(), 150);
  };

  const showTopicGrid = viewMode === 'topics' && topic === 'ALL';

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mistake Bank & Spaced Revision</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Get a missed question right <strong>2 times in a row</strong> to move it to <strong>Mastered</strong>. Mastered questions resurface automatically after <strong>7 days</strong>.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handlePrintSheet}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Printer className="h-4 w-4" /> Print / PDF Sheet
          </button>
          <button
            type="button"
            disabled={items.length === 0 || Boolean(launchingKey)}
            onClick={handleRetestFiltered}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {launchingKey === 'main'
              ? 'Starting Re-test…'
              : items.length === 0
              ? 'No Questions to Re-test'
              : `${shuffle ? 'Random ' : ''}Re-test ${mainLaunchCount}${
                  mainLaunchCount < items.length ? ` of ${items.length}` : ''
                }`}
          </button>
        </div>
      </div>

      {/* Tabs + Re-test Preferences Card */}
      <div className="no-print mb-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Status Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((t) => {
              const active = type === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setType(t.id);
                    setSubject('ALL');
                    setTopic('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? t.id === 'revised'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {t.id === 'revised' && <CheckCircle2 className="h-3.5 w-3.5" />}
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* View Mode Toggle */}
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setViewMode('topics');
                setTopic('ALL');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                showTopicGrid
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" /> Topic-wise
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                !showTopicGrid
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <List className="h-3.5 w-3.5" /> List View
            </button>
          </div>
        </div>

        {/* Filters & Re-test Settings */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <select
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              setTopic('ALL');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="ALL">All Subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              if (e.target.value !== 'ALL') setViewMode('list');
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="ALL">All Topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {/* Question Limit Controls */}
          <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-200 pl-3 dark:border-slate-700">
            <span className="text-[11px] font-semibold text-slate-500">Limit:</span>
            {LIMIT_PRESETS.map((preset) => {
              const isActive = questionLimit === preset;
              return (
                <button
                  key={String(preset)}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset === 'ALL' ? 'All' : preset}
                </button>
              );
            })}
            <input
              type="text"
              inputMode="numeric"
              value={customLimitInput}
              onChange={(e) => handleCustomLimitChange(e.target.value)}
              placeholder="Custom"
              title="Enter any custom question limit"
              className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-center font-mono text-[11px] outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          {/* Shuffle & Mode */}
          <div className="flex items-center gap-2 border-l border-slate-200 pl-3 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setShuffle((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                shuffle
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Shuffle className="h-3 w-3" /> {shuffle ? 'Random On' : 'In Order'}
            </button>

            <select
              value={retestMode}
              onChange={(e) => setRetestMode(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="practice">Practice Mode</option>
              <option value="exam">Exam Mode</option>
            </select>
          </div>

          <span className="ml-auto text-xs font-semibold text-slate-500">
            {items.length} question{items.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading mistake bank…</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <Sparkles className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
          <h3 className="text-base font-semibold">
            {type === 'revised'
              ? 'No revisioned questions yet'
              : 'Mistake Bank is clean!'}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {type === 'revised'
              ? 'When you re-test mistakes and answer them correctly, they will appear here as Revisioned.'
              : 'Incorrect answers and bookmarked questions from completed quizzes will appear here.'}
          </p>
        </div>
      ) : showTopicGrid ? (
        <div className="space-y-6">
          {groupedBySubject.map(([subjName, topicList]) => {
            const subjTotal = topicList.reduce((sum, g) => sum + g.displayCount, 0);
            const subjRevised = topicList.reduce((sum, g) => sum + g.revisedCount, 0);
            return (
              <section key={subjName}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {subjName}
                    </h2>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {subjTotal} question{subjTotal === 1 ? '' : 's'}
                    </span>
                    {subjRevised > 0 && type !== 'revised' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> {subjRevised} revisioned
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {topicList.map((grp) => {
                    const drillKey = `${grp.subject}|||${grp.topic}`;
                    const totalEver = grp.incorrectCount + grp.revisedCount;
                    const pctRevised =
                      totalEver > 0 ? Math.round((grp.revisedCount / totalEver) * 100) : 0;
                    const launchCount = effectiveLimit
                      ? Math.min(effectiveLimit, grp.displayCount)
                      : grp.displayCount;

                    return (
                      <div
                        key={drillKey}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                              {grp.topic}
                            </h3>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                type === 'revised'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {grp.displayCount}
                            </span>
                          </div>

                          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500">
                            {grp.incorrectCount > 0 && (
                              <span>{grp.incorrectCount} pending</span>
                            )}
                            {grp.bookmarkedCount > 0 && (
                              <span>{grp.bookmarkedCount} bookmarked</span>
                            )}
                            {grp.revisedCount > 0 && (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                {grp.revisedCount} revisioned
                              </span>
                            )}
                          </div>

                          {totalEver > 0 && (
                            <div className="mt-3">
                              <div className="mb-1 flex justify-between text-[10px] font-medium text-slate-400">
                                <span>Revision Progress</span>
                                <span>{pctRevised}%</span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-emerald-500 transition-all"
                                  style={{ width: `${pctRevised}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="mt-4 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSubject(grp.subject);
                              setTopic(grp.topic);
                              setViewMode('list');
                            }}
                            className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(launchingKey)}
                            onClick={() => handleRetestTopic(grp)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            {launchingKey === drillKey ? 'Starting…' : `Practice (${launchCount})`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {topic !== 'ALL' && (
            <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
              <span>
                Showing topic: <strong>{topic}</strong> ({subject})
              </span>
              <button
                type="button"
                onClick={() => {
                  setTopic('ALL');
                  setViewMode('topics');
                }}
                className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              >
                ← Back to all topics
              </button>
            </div>
          )}

          {items.map((item) => (
            <article
              key={item.question_id}
              className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                    {item.subject}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {item.topic}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.is_due_for_review && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                      <Clock className="h-3 w-3" /> Due for Review (7d)
                    </span>
                  )}
                  {item.is_half_revised && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                      <CheckCircle2 className="h-3 w-3" /> 1/2 Retry Done
                    </span>
                  )}
                  {item.is_revised && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> Mastered (2/2)
                      {item.revised_at
                        ? ` · ${new Date(item.revised_at).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}`
                        : ''}
                    </span>
                  )}
                  {item.mistake_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      <AlertTriangle className="h-3 w-3" /> Missed {item.mistake_count}×
                    </span>
                  )}
                  {item.is_bookmarked && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      <Bookmark className="h-3 w-3" /> Bookmarked
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setReportingQ(item)}
                    title="Report typo or wrong answer key"
                    className="no-print rounded-md border border-slate-200 p-1 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700"
                  >
                    <AlertOctagon className="h-3 w-3" />
                  </button>
                </div>
              </div>

              <p className="mb-3 whitespace-pre-wrap text-sm font-medium leading-relaxed">
                {item.question_text}
              </p>

              {item.question_image && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700">
                  <img src={item.question_image} alt="Question" className="mx-auto max-h-56" />
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {item.options.map((opt, idx) => {
                  const isCorrect = item.correct_options.includes(idx);
                  const wasWrongPick =
                    (item.is_revised
                      ? item.last_wrong_option === idx
                      : item.last_selected_option === idx) && !isCorrect;
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                          : wasWrongPick
                          ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40'
                      }`}
                    >
                      <strong className="mr-1.5">{OPTION_LETTERS[idx]}.</strong>
                      {opt}
                    </div>
                  );
                })}
              </div>

              {item.explanation && (
                <div className="mt-3 rounded-xl border-l-4 border-indigo-500 bg-indigo-50/60 p-3 text-xs leading-relaxed dark:bg-indigo-950/30">
                  <strong>Explanation:</strong>{' '}
                  <span className="whitespace-pre-wrap">{item.explanation}</span>
                </div>
              )}

              <PersonalNoteBox
                questionId={item.question_id}
                initialNote={notes[String(item.question_id)] || ''}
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
          ))}
        </div>
      )}

      {reportingQ && (
        <ReportErrorModal question={reportingQ} onClose={() => setReportingQ(null)} />
      )}
    </div>
  );
}
