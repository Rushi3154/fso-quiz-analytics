import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Bookmark, Play, Sparkles } from 'lucide-react';
import { apiFetch, OPTION_LETTERS } from '../lib/api';

export default function MistakeBankPage({ onAttemptChanged }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [topics, setTopics] = useState([]);
  const [subject, setSubject] = useState('ALL');
  const [topic, setTopic] = useState('ALL');
  const [type, setType] = useState('all'); // 'all' | 'incorrect' | 'bookmarked'
  const [loading, setLoading] = useState(true);
  const [launching, setLaunching] = useState(false);

  const loadMistakes = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ subject, topic, type });
      const data = await apiFetch(`/api/analytics/mistakes?${params}`);
      setItems(data.items);
      if (subject === 'ALL') setSubjects(data.subjects);
      setTopics(data.topics);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMistakes();
  }, [subject, topic, type]);

  const handleRetestMistakes = async () => {
    if (items.length === 0) return;
    setLaunching(true);
    try {
      const qIds = items.slice(0, 50).map((i) => i.question_id);
      const res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: JSON.stringify({
          questionIds: qIds,
          customTitle: '[Drill] Mistake Bank Re-test',
          mode: 'practice',
          shuffle: true,
        }),
      });
      onAttemptChanged?.();
      navigate(`/attempt/${res.attemptId}`);
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mistake Bank & Bookmarks</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Targeted repository of every missed or bookmarked question across your attempts.
          </p>
        </div>

        <button
          type="button"
          disabled={items.length === 0 || launching}
          onClick={handleRetestMistakes}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
        >
          <Play className="h-4 w-4" />
          {launching
            ? 'Starting Re-test…'
            : `Re-test ${Math.min(50, items.length)} Filtered Question${
                items.length === 1 ? '' : 's'
              }`}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex gap-1.5">
          {[
            ['all', 'All Saved'],
            ['incorrect', 'Incorrect Only'],
            ['bookmarked', 'Bookmarked Only'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setType(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                type === k
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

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
          onChange={(e) => setTopic(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Topics</option>
          {topics.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <span className="ml-auto text-xs font-semibold text-slate-500">
          {items.length} question{items.length === 1 ? '' : 's'}
        </span>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading mistake bank…</div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <Sparkles className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
          <h3 className="text-base font-semibold">Mistake Bank is clean!</h3>
          <p className="mt-1 text-sm text-slate-500">
            Incorrect answers and bookmarked questions from completed quizzes will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <article
              key={item.question_id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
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

                <div className="flex items-center gap-2">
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
                  const wasWrongPick = item.last_selected_option === idx && !isCorrect;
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
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
