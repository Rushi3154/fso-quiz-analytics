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
  Pencil,
  Plus,
  KeyRound,
  Save,
  X,
  PlayCircle,
  Info,
  AlertOctagon,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, formatDuration, OPTION_LETTERS } from '../lib/api';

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

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const [tab, setTab] = useState('users'); // 'users' | 'attempts' | 'trackers' | 'quizzes'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [summary, setSummary] = useState(null);
  const [users, setUsers] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [trackers, setTrackers] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [errata, setErrata] = useState([]);

  const [attemptUserFilter, setAttemptUserFilter] = useState('ALL');
  const [attemptStatusFilter, setAttemptStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Tracker editor state
  const [expandedTrackerId, setExpandedTrackerId] = useState(null);
  const [trackerDrafts, setTrackerDrafts] = useState({});
  const [savingTrackerUserId, setSavingTrackerUserId] = useState(null);

  // Modals
  const [userModal, setUserModal] = useState(null); // { mode: 'create'|'edit', id?, username, email, password, isAdmin? }
  const [attemptModal, setAttemptModal] = useState(null);
  const [quizModal, setQuizModal] = useState(null);
  const [questionModal, setQuestionModal] = useState(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [overviewRes, attemptsRes, trackersRes, quizzesRes, errataRes] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/attempts'),
        apiFetch('/api/admin/trackers'),
        apiFetch('/api/admin/quizzes'),
        apiFetch('/api/admin/errata').catch(() => ({ reports: [] })),
      ]);
      setSummary(overviewRes.summary);
      setUsers(overviewRes.users || []);
      setAttempts(attemptsRes.attempts || []);
      setTrackers(trackersRes.trackers || []);
      setQuizzes(quizzesRes.quizzes || []);
      setErrata(errataRes.reports || []);
    } catch (err) {
      setError(err.message || 'Failed to load admin records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ---------- USER ACTIONS ----------
  const openCreateUser = () => {
    setModalError('');
    setUserModal({ mode: 'create', username: '', email: '', password: '' });
  };

  const openEditUser = (u) => {
    setModalError('');
    setUserModal({
      mode: 'edit',
      id: u.id,
      username: u.username || '',
      email: u.email || '',
      password: '',
      isAdmin: u.isAdmin,
    });
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setModalError('');
    if (!userModal) return;

    const cleanPass = userModal.password.replace(/\D/g, '').slice(0, 6);
    if (userModal.mode === 'create' && !/^\d{6}$/.test(cleanPass)) {
      setModalError('Passcode must be exactly 6 digits.');
      return;
    }
    if (userModal.mode === 'edit' && cleanPass && !/^\d{6}$/.test(cleanPass)) {
      setModalError('If resetting passcode, enter all 6 digits.');
      return;
    }

    setModalSaving(true);
    try {
      if (userModal.mode === 'create') {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userModal.username.trim(),
            email: userModal.email.trim(),
            password: cleanPass,
          }),
        });
        showNotice(`Created user "${userModal.username.trim()}".`);
      } else {
        const payload = {
          email: userModal.email.trim(),
        };
        if (!userModal.isAdmin) {
          payload.username = userModal.username.trim();
        }
        if (cleanPass) {
          payload.password = cleanPass;
        }
        await apiFetch(`/api/admin/users/${userModal.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showNotice(
          cleanPass
            ? `Updated "${userModal.username.trim()}" and reset their 6-digit passcode.`
            : `Updated "${userModal.username.trim()}".`
        );
      }
      setUserModal(null);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to save user.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (
      !window.confirm(
        `Permanently delete user "${u.username}" and ALL of their attempts and tracker data?`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      showNotice(`Deleted user "${u.username}".`);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete user.');
    }
  };

  // ---------- ATTEMPT ACTIONS ----------
  const openEditAttempt = (att) => {
    setModalError('');
    setAttemptModal({
      id: att.id,
      userLabel: att.user?.username || `User #${att.user_id}`,
      quizTitle: att.quiz?.title || `Quiz #${att.quiz_id}`,
      status: att.completed_at ? 'completed' : 'active',
      mode: att.mode || 'exam',
      total_score: String(att.total_score ?? 0),
      max_score: String(att.max_score ?? 0),
      accuracy_percentage: String(att.accuracy_percentage ?? 0),
      correct_count: String(att.correct_count ?? 0),
      incorrect_count: String(att.incorrect_count ?? 0),
      skipped_count: String(att.skipped_count ?? 0),
      total_time_seconds: String(att.total_time_seconds ?? 0),
      positive_marks: String(att.positive_marks ?? 1),
      negative_marks: String(att.negative_marks ?? 0.25),
      subject_filter: att.subject_filter || '',
    });
  };

  const handleSaveAttempt = async (e) => {
    e.preventDefault();
    if (!attemptModal) return;
    setModalError('');
    setModalSaving(true);
    try {
      await apiFetch(`/api/admin/attempts/${attemptModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: attemptModal.status,
          mode: attemptModal.mode,
          total_score: Number(attemptModal.total_score),
          max_score: Number(attemptModal.max_score),
          accuracy_percentage: Number(attemptModal.accuracy_percentage),
          correct_count: Number(attemptModal.correct_count),
          incorrect_count: Number(attemptModal.incorrect_count),
          skipped_count: Number(attemptModal.skipped_count),
          total_time_seconds: Number(attemptModal.total_time_seconds),
          positive_marks: Number(attemptModal.positive_marks),
          negative_marks: Number(attemptModal.negative_marks),
          subject_filter: attemptModal.subject_filter,
        }),
      });
      setAttemptModal(null);
      showNotice(`Updated attempt #${attemptModal.id}.`);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to update attempt.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteAttempt = async (attempt) => {
    const label = `${attempt.user?.username || 'User'} — ${attempt.quiz?.title || 'Quiz'}`;
    if (!window.confirm(`Delete this attempt record?\n\n${label}`)) return;
    try {
      await apiFetch(`/api/attempts/${attempt.id}`, { method: 'DELETE' });
      showNotice('Attempt deleted.');
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete attempt.');
    }
  };

  // ---------- TRACKER ACTIONS ----------
  const toggleTracker = (t) => {
    if (expandedTrackerId === t.id) {
      setExpandedTrackerId(null);
      return;
    }
    setExpandedTrackerId(t.id);
    setTrackerDrafts((prev) => ({
      ...prev,
      [t.id]: prev[t.id] ?? JSON.stringify(t.data, null, 2),
    }));
  };

  const handleSaveTracker = async (t) => {
    const rawText = trackerDrafts[t.id];
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      alert('Invalid JSON format. Fix syntax errors before saving.');
      return;
    }
    setSavingTrackerUserId(t.user.id);
    try {
      await apiFetch(`/api/admin/trackers/${t.user.id}`, {
        method: 'PUT',
        body: JSON.stringify({ data: parsed }),
      });
      showNotice(`Saved tracker data for "${t.user.username}".`);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to save tracker state.');
    } finally {
      setSavingTrackerUserId(null);
    }
  };

  const handleDeleteTracker = async (t) => {
    if (!window.confirm(`Reset/delete FSO tracker data for "${t.user.username}"?`)) return;
    try {
      await apiFetch(`/api/admin/trackers/${t.user.id}`, { method: 'DELETE' });
      showNotice(`Deleted tracker data for "${t.user.username}".`);
      setExpandedTrackerId(null);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete tracker.');
    }
  };

  // ---------- QUIZ ACTIONS ----------
  const openEditQuiz = (qz) => {
    setModalError('');
    setQuizModal({
      id: qz.id,
      title: qz.title || '',
      description: qz.description || '',
      positive_marks: String(qz.positive_marks ?? 1),
      negative_marks: String(qz.negative_marks ?? 0.25),
      default_time_limit: qz.default_time_limit ? String(qz.default_time_limit) : '',
    });
  };

  const handleSaveQuiz = async (e) => {
    e.preventDefault();
    if (!quizModal) return;
    setModalError('');
    setModalSaving(true);
    try {
      await apiFetch(`/api/admin/quizzes/${quizModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: quizModal.title.trim(),
          description: quizModal.description.trim(),
          positive_marks: Number(quizModal.positive_marks),
          negative_marks: Number(quizModal.negative_marks),
          default_time_limit: quizModal.default_time_limit.trim(),
        }),
      });
      setQuizModal(null);
      showNotice(`Updated quiz "${quizModal.title.trim()}".`);
      await loadAll();
    } catch (err) {
      setModalError(err.message || 'Failed to update quiz.');
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteQuiz = async (qz) => {
    if (
      !window.confirm(
        `Delete quiz "${qz.title}"?\n\nThis will permanently delete ${qz.question_count} questions and ${qz.attempt_count} attempts.`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/admin/quizzes/${qz.id}`, { method: 'DELETE' });
      showNotice(`Deleted quiz "${qz.title}".`);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete quiz.');
    }
  };

  // ---------- ERRATA & QUESTION EDIT ACTIONS ----------
  const handleUpdateErrataStatus = async (rep, status) => {
    try {
      await apiFetch(`/api/admin/errata/${rep.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ reporterUserId: rep.reporter_user_id, status }),
      });
      showNotice(`Marked report as ${status}.`);
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to update report.');
    }
  };

  const handleDeleteErrata = async (rep) => {
    if (!window.confirm('Delete this error report?')) return;
    try {
      await apiFetch(`/api/admin/errata/${rep.id}?reporterUserId=${rep.reporter_user_id}`, {
        method: 'DELETE',
      });
      showNotice('Error report deleted.');
      await loadAll();
    } catch (err) {
      alert(err.message || 'Failed to delete report.');
    }
  };

  const openEditQuestion = async (questionId) => {
    setModalError('');
    try {
      const res = await apiFetch(`/api/admin/questions/${questionId}`);
      const q = res.question;
      setQuestionModal({
        id: q.id,
        question_text: q.question_text || '',
        options: Array.isArray(q.options) ? [...q.options] : [],
        correct_option: String(q.correct_option ?? '0'),
        explanation: q.explanation || '',
        subject: q.subject || '',
        topic: q.topic || '',
      });
    } catch (err) {
      alert(err.message || 'Failed to load question.');
    }
  };

  const handleSaveQuestion = async (e) => {
    e.preventDefault();
    if (!questionModal) return;
    setModalSaving(true);
    setModalError('');
    try {
      await apiFetch(`/api/admin/questions/${questionModal.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          question_text: questionModal.question_text,
          options: questionModal.options,
          correct_option: Number(questionModal.correct_option.split(',')[0] || 0),
          explanation: questionModal.explanation,
          subject: questionModal.subject,
          topic: questionModal.topic,
        }),
      });
      setQuestionModal(null);
      showNotice(`Updated Question #${questionModal.id}.`);
    } catch (err) {
      setModalError(err.message || 'Failed to update question.');
    } finally {
      setModalSaving(false);
    }
  };

  // ---------- FILTERS ----------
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

  const openErrataCount = errata.filter((r) => r.status === 'open').length;

  const tabs = [
    { id: 'users', label: `Users (${users.length})`, icon: Users },
    { id: 'attempts', label: `All Attempts (${attempts.length})`, icon: History },
    { id: 'trackers', label: `FSO Trackers (${trackers.length})`, icon: ClipboardCheck },
    { id: 'quizzes', label: `Quizzes (${quizzes.length})`, icon: BookOpen },
    {
      id: 'errata',
      label: `Errata (${openErrataCount > 0 ? `${openErrataCount} open` : errata.length})`,
      icon: AlertOctagon,
    },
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
              Full control over all user accounts, passcodes, quiz attempts, FSO trackers, and quizzes.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {tab === 'users' && (
            <button
              type="button"
              onClick={openCreateUser}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> New User
            </button>
          )}
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {notice}
        </div>
      )}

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

      {tab === 'users' && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
          <span>
            For security, existing 6-digit passcodes are stored as one-way <strong>bcrypt</strong> hashes and cannot be viewed in plain text. You can click <strong>Edit / Reset PIN</strong> on any user to immediately set a new passcode, rename them, or delete their account.
          </span>
        </div>
      )}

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
                  <th className="px-4 py-3 text-right">Actions</th>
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
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAttemptUserFilter(String(u.id));
                            setTab('attempts');
                          }}
                          className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                        >
                          Attempts
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="h-3 w-3" /> Edit / Reset PIN
                        </button>
                        {!u.isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title="Delete user"
                            className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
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
                        #{att.id} · {att.mode} · {att._count?.responses || 0} Qs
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
                        {att.completed_at ? (
                          <Link
                            to={`/attempt/${att.id}/review`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                          >
                            <Eye className="h-3 w-3" /> Review
                          </Link>
                        ) : (
                          <Link
                            to={`/attempt/${att.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-300"
                          >
                            <PlayCircle className="h-3 w-3" /> Open
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditAttempt(att)}
                          title="Edit attempt"
                          className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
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
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500">
                        Updated {formatDate(t.updated_at)}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleTracker(t)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        {isOpen ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" /> Close
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" /> Edit JSON
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTracker(t)}
                        title="Reset/Delete tracker"
                        className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <div className="mt-3 space-y-2">
                      <textarea
                        rows={14}
                        value={trackerDrafts[t.id] ?? JSON.stringify(t.data, null, 2)}
                        onChange={(e) =>
                          setTrackerDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] text-slate-100 outline-none focus:border-indigo-500 dark:border-slate-700"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setTrackerDrafts((prev) => ({
                              ...prev,
                              [t.id]: JSON.stringify(t.data, null, 2),
                            }))
                          }
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          Revert
                        </button>
                        <button
                          type="button"
                          disabled={savingTrackerUserId === t.user.id}
                          onClick={() => handleSaveTracker(t)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingTrackerUserId === t.user.id ? 'Saving…' : 'Save Tracker JSON'}
                        </button>
                      </div>
                    </div>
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
        ) : tab === 'errata' ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {errata.map((rep) => (
              <div key={`${rep.reporter_user_id}-${rep.id}`} className="p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          rep.status === 'open'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : rep.status === 'resolved'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {rep.status}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {rep.reason}
                      </span>
                      <span className="text-slate-500">
                        · Q#{rep.question_id} ({rep.quiz_title})
                      </span>
                      <span className="text-slate-500">
                        · by <strong>{rep.reporter_username}</strong>
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {rep.question_snippet}…
                    </div>
                    {rep.details && (
                      <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        Note: {rep.details}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400">
                      {rep.subject} · {rep.topic} · Reported {formatDate(rep.created_at)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditQuestion(rep.question_id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300"
                    >
                      <Pencil className="h-3 w-3" /> Edit Question
                    </button>
                    {rep.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateErrataStatus(rep, 'resolved')}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Resolve
                      </button>
                    )}
                    {rep.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateErrataStatus(rep, 'dismissed')}
                        className="rounded-md border border-slate-200 px-2.5 py-1 font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        Dismiss
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteErrata(rep)}
                      className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-slate-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {errata.length === 0 && (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No question error reports yet.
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
                  <th className="px-4 py-3 text-right">Actions</th>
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
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditQuiz(qz)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuiz(qz)}
                          title="Delete quiz"
                          className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredQuizzes.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No matching quizzes found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit User Modal */}
      {userModal && (
        <Modal
          title={
            userModal.mode === 'create'
              ? 'Create New User Account'
              : `Edit User / Reset Passcode — ${userModal.username}`
          }
          onClose={() => setUserModal(null)}
        >
          <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
            {modalError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {modalError}
              </div>
            )}
            <div>
              <label className="mb-1 block font-semibold">Name (Username)</label>
              <input
                type="text"
                required
                disabled={userModal.isAdmin}
                value={userModal.username}
                onChange={(e) => setUserModal({ ...userModal, username: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Email (optional)</label>
              <input
                type="email"
                value={userModal.email}
                onChange={(e) => setUserModal({ ...userModal, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">
                {userModal.mode === 'create'
                  ? '6-Digit Passcode'
                  : 'New 6-Digit Passcode (leave blank to keep current)'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required={userModal.mode === 'create'}
                value={userModal.password}
                onChange={(e) =>
                  setUserModal({
                    ...userModal,
                    password: e.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
                placeholder="e.g. 123456"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tracking-widest dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {modalSaving ? 'Saving…' : 'Save User'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Attempt Modal */}
      {attemptModal && (
        <Modal
          title={`Edit Attempt #${attemptModal.id} — ${attemptModal.userLabel}`}
          onClose={() => setAttemptModal(null)}
        >
          <form onSubmit={handleSaveAttempt} className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {attemptModal.quizTitle}
            </div>
            {modalError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Status</label>
                <select
                  value={attemptModal.status}
                  onChange={(e) => setAttemptModal({ ...attemptModal, status: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="completed">Completed</option>
                  <option value="active">In Progress</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Mode</label>
                <select
                  value={attemptModal.mode}
                  onChange={(e) => setAttemptModal({ ...attemptModal, mode: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="exam">Exam</option>
                  <option value="practice">Practice</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Total Score</label>
                <input
                  type="number"
                  step="any"
                  value={attemptModal.total_score}
                  onChange={(e) => setAttemptModal({ ...attemptModal, total_score: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Max Score</label>
                <input
                  type="number"
                  step="any"
                  value={attemptModal.max_score}
                  onChange={(e) => setAttemptModal({ ...attemptModal, max_score: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Accuracy (%)</label>
                <input
                  type="number"
                  step="any"
                  value={attemptModal.accuracy_percentage}
                  onChange={(e) =>
                    setAttemptModal({ ...attemptModal, accuracy_percentage: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Total Time (sec)</label>
                <input
                  type="number"
                  value={attemptModal.total_time_seconds}
                  onChange={(e) =>
                    setAttemptModal({ ...attemptModal, total_time_seconds: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Correct / Wrong / Skipped</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    value={attemptModal.correct_count}
                    onChange={(e) =>
                      setAttemptModal({ ...attemptModal, correct_count: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    value={attemptModal.incorrect_count}
                    onChange={(e) =>
                      setAttemptModal({ ...attemptModal, incorrect_count: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    value={attemptModal.skipped_count}
                    onChange={(e) =>
                      setAttemptModal({ ...attemptModal, skipped_count: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold">+ / - Marks</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    step="any"
                    value={attemptModal.positive_marks}
                    onChange={(e) =>
                      setAttemptModal({ ...attemptModal, positive_marks: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    step="any"
                    value={attemptModal.negative_marks}
                    onChange={(e) =>
                      setAttemptModal({ ...attemptModal, negative_marks: e.target.value })
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Subject / Drill Label</label>
              <input
                type="text"
                value={attemptModal.subject_filter}
                onChange={(e) =>
                  setAttemptModal({ ...attemptModal, subject_filter: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAttemptModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {modalSaving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Quiz Modal */}
      {quizModal && (
        <Modal title={`Edit Quiz #${quizModal.id}`} onClose={() => setQuizModal(null)}>
          <form onSubmit={handleSaveQuiz} className="space-y-3 text-xs">
            {modalError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {modalError}
              </div>
            )}
            <div>
              <label className="mb-1 block font-semibold">Quiz Title</label>
              <input
                type="text"
                required
                value={quizModal.title}
                onChange={(e) => setQuizModal({ ...quizModal, title: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Description</label>
              <textarea
                rows={2}
                value={quizModal.description}
                onChange={(e) => setQuizModal({ ...quizModal, description: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-semibold">+ Marks</label>
                <input
                  type="number"
                  step="any"
                  value={quizModal.positive_marks}
                  onChange={(e) => setQuizModal({ ...quizModal, positive_marks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">- Marks</label>
                <input
                  type="number"
                  step="any"
                  value={quizModal.negative_marks}
                  onChange={(e) => setQuizModal({ ...quizModal, negative_marks: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Time Limit (sec)</label>
                <input
                  type="number"
                  value={quizModal.default_time_limit}
                  onChange={(e) =>
                    setQuizModal({ ...quizModal, default_time_limit: e.target.value })
                  }
                  placeholder="Optional"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuizModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {modalSaving ? 'Saving…' : 'Save Quiz'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Question Modal (from Errata Reports) */}
      {questionModal && (
        <Modal
          title={`Fix Question #${questionModal.id}`}
          onClose={() => setQuestionModal(null)}
        >
          <form onSubmit={handleSaveQuestion} className="max-h-[75vh] space-y-3 overflow-y-auto pr-1 text-xs">
            {modalError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold">Subject</label>
                <input
                  type="text"
                  value={questionModal.subject}
                  onChange={(e) => setQuestionModal({ ...questionModal, subject: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Topic</label>
                <input
                  type="text"
                  value={questionModal.topic}
                  onChange={(e) => setQuestionModal({ ...questionModal, topic: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Question Text</label>
              <textarea
                rows={3}
                value={questionModal.question_text}
                onChange={(e) =>
                  setQuestionModal({ ...questionModal, question_text: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-semibold">Options & Correct Answer</label>
              {questionModal.options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct_opt"
                    checked={String(idx) === String(questionModal.correct_option).split(',')[0]}
                    onChange={() =>
                      setQuestionModal({ ...questionModal, correct_option: String(idx) })
                    }
                  />
                  <span className="w-5 font-bold">{OPTION_LETTERS[idx]}</span>
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...questionModal.options];
                      next[idx] = e.target.value;
                      setQuestionModal({ ...questionModal, options: next });
                    }}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              ))}
            </div>
            <div>
              <label className="mb-1 block font-semibold">Explanation</label>
              <textarea
                rows={3}
                value={questionModal.explanation}
                onChange={(e) =>
                  setQuestionModal({ ...questionModal, explanation: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuestionModal(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={modalSaving}
                className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {modalSaving ? 'Saving…' : 'Save Question'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
