import { useEffect, useState } from 'react';
import { Search, Flag, Sparkles } from 'lucide-react';
import { apiFetch, OPTION_LETTERS } from '../lib/api';
import { PersonalNoteBox, ReportErrorModal } from '../components/QuestionHelpers';

export default function SearchBankPage() {
  const [query, setQuery] = useState('');
  const [quizId, setQuizId] = useState('ALL');
  const [quizzes, setQuizzes] = useState([]);
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [reportingQ, setReportingQ] = useState(null);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/quizzes').catch(() => ({ quizzes: [] })),
      apiFetch('/api/extras/notes').catch(() => ({ notes: {} })),
    ]).then(([qRes, nRes]) => {
      setQuizzes(qRes.quizzes || []);
      setNotes(nRes.notes || {});
    });
  }, []);

  const runSearch = async (e) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    setSearched(true);
    try {
      const params = new URLSearchParams({ q: trimmed, quizId, limit: '40' });
      const data = await apiFetch(`/api/quizzes/search?${params}`);
      setResults(data.questions || []);
      setTotal(data.total || 0);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Quick Question Search</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Search across all question banks in English or Gujarati to quickly revise answers and explanations.
        </p>
      </div>

      <form
        onSubmit={runSearch}
        className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type any keyword, topic, or Gujarati term…"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <select
          value={quizId}
          onChange={(e) => setQuizId(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Question Banks</option>
          {quizzes.map((qz) => (
            <option key={qz.id} value={String(qz.id)}>
              {qz.title}
            </option>
          ))}
        </select>

        <button
          type="submit"
          disabled={loading || query.trim().length < 2}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Search className="h-4 w-4" />
          {loading ? 'Searching…' : 'Search'}
        </button>
      </form>

      {!searched ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <Sparkles className="mx-auto mb-2 h-8 w-8 text-indigo-500" />
          <p className="text-sm text-slate-500">
            Enter at least 2 characters above to search instantly across the full question bank.
          </p>
        </div>
      ) : loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Searching question bank…</div>
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
          No matching questions found for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="text-xs font-semibold text-slate-500">
            Showing {results.length} of {total.toLocaleString()} matching question{total === 1 ? '' : 's'}
          </div>

          {results.map((item) => (
            <article
              key={item.id}
              className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {item.quiz_title}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                    {item.subject}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {item.topic}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setReportingQ(item)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300"
                >
                  <Flag className="h-3 w-3" /> Report Error
                </button>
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
                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border px-3 py-2 text-xs ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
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
                questionId={item.id}
                initialNote={notes[String(item.id)] || ''}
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
