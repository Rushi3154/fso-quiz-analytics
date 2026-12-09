import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CheckCircle2, PlayCircle, Eye, Trash2 } from 'lucide-react';
import { apiFetch, formatDuration } from '../lib/api';

export default function AttemptsHistoryPage({ onAttemptChanged }) {
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAttempts = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/attempts');
      setAttempts(data.attempts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttempts();
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this attempt record?')) return;
    await apiFetch(`/api/attempts/${id}`, { method: 'DELETE' });
    onAttemptChanged?.();
    loadAttempts();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Attempt History</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Resume paused sessions or review completed exam evaluations.
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading attempt history…</div>
      ) : attempts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm text-slate-500">No quiz attempts recorded yet.</p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
          >
            Browse Quizzes
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3">Quiz</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Accuracy</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {attempts.map((a) => {
                  const completed = Boolean(a.completed_at);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {a.quiz?.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {a.subject_filter || `${a._count?.responses || 0} questions`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize dark:bg-slate-800">
                          {a.mode}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold">
                        {completed ? `${a.total_score} / ${a.max_score}` : 'In progress'}
                      </td>
                      <td className="px-4 py-3.5">
                        {completed ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                            {a.accuracy_percentage}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                            <PlayCircle className="h-3.5 w-3.5" /> Active
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {formatDuration(a.total_time_seconds)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {new Date(a.completed_at || a.started_at).toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={completed ? `/attempt/${a.id}/review` : `/attempt/${a.id}`}
                            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                              completed
                                ? 'bg-slate-800 hover:bg-slate-700 dark:bg-indigo-600'
                                : 'bg-amber-600 hover:bg-amber-700'
                            }`}
                          >
                            {completed ? (
                              <>
                                <Eye className="h-3.5 w-3.5" /> Review
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5" /> Resume
                              </>
                            )}
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDelete(a.id)}
                            className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-slate-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
