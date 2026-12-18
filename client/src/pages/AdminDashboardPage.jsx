import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  Users,
  BookOpen,
  ClipboardCheck,
  History,
  RefreshCw,
  Eye,
  Trash2,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { apiFetch, formatDuration } from '../lib/api';

function formatDate(val) {
  if (!val) return '—';
  return new Date(val).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AdminDashboardPage() {
  const [tab, setTab] = useState('users'); // 'users' | 'attempts' | 'trackers' | 'quizzes'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [trackers, setTrackers] = useState([]);
  const [quizzes, setQuizzes] = useState([]);

  const [attemptUserFilter, setAttemptUserFilter] = useState('ALL');
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedTrackerId, setExpandedTrackerId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, attemptsRes, trackersRes, quizzesRes] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/attempts'),
        apiFetch('/api/admin/trackers'),
        apiFetch('/api/admin/quizzes'),
      ]);
      setSummary(overviewRes.summary);
      setUsers(overviewRes.users || []);
      setAttempts(attemptsRes.attempts || []);
      setTrackers(trackersRes.trackers || []);
      setQuizzes(quizzesRes.quizzes || []);
    } catch (err) {
      setError(err.message || 'Failed to load admin records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleDeleteAttempt = async (attempt) => {
    const label = `${attempt.user?.username || 'User'} — ${attempt.quiz?.title || 'Quiz'}`;
    if (!window.confirm(`Delete this attempt record?\n\n${label}`)) return;
    try {
      await apiFetch(`/api/attempts/${attempt.id}`, { method: 'DELETE' });
      setAttempts((prev) => prev.filter((a) => a.id !== attempt.id));
      loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete attempt.');
    }
  };

  const filteredAttempts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return attempts.filter((att) => {
      if (attemptUserFilter !== 'ALL' && String(att.user_id) !== attemptUserFilter) {
        return false;
      }
      if (attemptStatusFilter === 'completed' && !att.completed_at) return false;
      if (attemptStatusFilter === 'active' && att.completed_at) return false;
      if (q) {
        const hay = `${att.user?.username || ''} ${att.quiz?.title || ''} ${att.subject_filter || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [attempts, attemptUserFilter, attemptStatusFilter, searchTerm]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      `${u.username || ''} ${u.email || ''}`.toLowerCase().includes(q)
    );
  }, [users, searchTerm]);

  const filteredTrackers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return trackers;
    return trackers.filter((t) =>
      `${t.user?.username || ''} ${t.summary?.personalName || ''}`.toLowerCase().includes(q)
    );
  }, [trackers, searchTerm]);

  const filteredQuizzes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return quizzes;
    return quizzes.filter((qz) =>
      `${qz.title || ''} ${qz.description || ''}`.toLowerCase().includes(q)
    );
  }, [quizzes, searchTerm]);

  const tabs = [
    { id: 'users', label: `Users (${users.length})`, icon: Users },
    { id: 'attempts', label: `All Attempts (${attempts.length})`, icon: History },
    { id: 'trackers', label: `FSO Trackers (${trackers.length})`, icon: ClipboardCheck },
    { id: 'quizzes', label: `Quizzes (${quizzes.length})`, icon: BookOpen },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete visibility across all user accounts, quiz attempts, FSO trackers, and question banks.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Records
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Users</div>
          <div className="mt-1 text-2xl font-bold">{summary?.totalUsers ?? '—'}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Attempts</div>
          <div className="mt-1 text-2xl font-bold">{summary?.totalAttempts ?? '—'}</div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.completedAttempts ?? 0} completed · {summary?.activeAttempts ?? 0} active
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Saved Responses</div>
          <div className="mt-1 text-2xl font-bold">
            {summary?.totalResponses?.toLocaleString?.() ?? '—'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">FSO Trackers</div>
          <div className="mt-1 text-2xl font-bold">{summary?.totalTrackers ?? '—'}</div>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Quizzes / Qs</div>
          <div className="mt-1 text-2xl font-bold">{summary?.totalQuizzes ?? '—'}</div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.totalQuestions?.toLocaleString?.() ?? 0} total questions
          </div>
        </div>
      </div>

      {/* Tab Bar & Search */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'attempts' && (
            <>
              <select
                value={attemptUserFilter}
                onChange={(e) => setAttemptUserFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="ALL">All Users</option>
                {users.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.username}
                  </option>
                ))}
              </select>
              <select
                value={attemptStatusFilter}
                onChange={(e) => setAttemptStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="ALL">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="active">In Progress</option>
              </select>
            </>
          )}

          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search records…"
              className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Main Content Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {loading && !summary ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading all records…</div>
        ) : tab === 'users' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Avg Accuracy</th>
                  <th className="px-4 py-3">Total Time</th>
                  <th className="px-4 py-3">FSO Tracker</th>
                  <th className="px-4 py-3">Last Active</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        <span>{u.username}</span>
                        {u.isAdmin && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            ADMIN
                          </span>
                        )}
                      </div>
                      {u.email && (
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatDate(u.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-semibold">{u.completedAttempts}</span> done
                      {u.activeAttempts > 0 && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          {u.activeAttempts} active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      {u.avgAccuracy !== null ? `${u.avgAccuracy}%` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600 dark:text-slate-300">
                      {formatDuration(u.totalTimeSeconds)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {u.tracker ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {u.tracker.trackedTopics} topics · {u.tracker.chaptersCount} ch ·{' '}
                          {u.tracker.currentAffairsCount} CA
                        </span>
                      ) : (
                        <span className="text-slate-400">Not started</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatDate(u.lastActiveAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAttemptUserFilter(String(u.id));
                          setTab('attempts');
                        }}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                      >
                        View Attempts
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No matching users found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === 'attempts' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Quiz</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Accuracy</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAttempts.map((att) => (
                  <tr key={att.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">
                      {att.user?.username || `User #${att.user_id}`}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {att.quiz?.title || `Quiz #${att.quiz_id}`}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {att.mode} · {att._count?.responses || 0} Qs
                        {att.subject_filter ? ` · ${att.subject_filter}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {att.completed_at ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Completed
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          In Progress
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono font-semibold">
                      {att.completed_at ? `${att.total_score} / ${att.max_score}` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono">
                      {att.completed_at ? `${att.accuracy_percentage}%` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-600 dark:text-slate-300">
                      {formatDuration(att.total_time_seconds)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatDate(att.started_at)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {att.completed_at && (
                          <Link
                            to={`/attempt/${att.id}/review`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                          >
                            <Eye className="h-3 w-3" /> Review
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteAttempt(att)}
                          title="Delete attempt"
                          className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredAttempts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No matching attempts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : tab === 'trackers' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTrackers.map((t) => {
              const isOpen = expandedTrackerId === t.id;
              return (
                <div key={t.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {t.user?.username}
                        {t.summary?.personalName && t.summary.personalName !== t.user?.username && (
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            ({t.summary.personalName})
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {t.summary.trackedTopics} topics tracked · {t.summary.completedTopics} completed ·{' '}
                        {t.summary.chaptersCount} chapters · {t.summary.currentAffairsCount} current affairs
                        {t.summary.examDate ? ` · Exam: ${t.summary.examDate}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-slate-500">
                        Updated {formatDate(t.updated_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedTrackerId(isOpen ? null : t.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        {isOpen ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" /> Hide JSON
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" /> View Data
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] text-slate-200">
                      {JSON.stringify(t.data, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
            {filteredTrackers.length === 0 && (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No FSO tracker records found.
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Quiz Title</th>
                  <th className="px-4 py-3">Questions</th>
                  <th className="px-4 py-3">Total Attempts</th>
                  <th className="px-4 py-3">Marking</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredQuizzes.map((qz) => (
                  <tr key={qz.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-slate-500">#{qz.id}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {qz.title}
                      </div>
                      {qz.description && (
                        <div className="text-[11px] text-slate-500">{qz.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">{qz.question_count}</td>
                    <td className="px-4 py-3 font-mono">{qz.attempt_count}</td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-500">
                      +{qz.positive_marks} / -{qz.negative_marks}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatDate(qz.created_at)}
                    </td>
                  </tr>
                ))}
                {filteredQuizzes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No matching quizzes found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
