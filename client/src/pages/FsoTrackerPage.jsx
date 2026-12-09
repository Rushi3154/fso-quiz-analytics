import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Upload,
  Undo2,
  Play,
  Plus,
  Search,
  CheckCircle2,
  FileText,
  Target,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { DAILY_QUOTES, FSO_STATUS_OPTIONS, FSO_UNITS } from '../data/fsoSyllabus';

const DEFAULT_CHAPTER = { firstRevision: false, secondRevision: false, pyq: false, test: false };
const DEFAULT_PROGRESS = { status: 'remaining', lectures: 0, note: '' };

function getDaysRemainingText(dateStr) {
  if (!dateStr) return 'No target date set';
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 'Invalid date';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Target is today';
  if (diffDays > 0) return `${diffDays} day${diffDays === 1 ? '' : 's'} remaining`;
  return `${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'} passed`;
}

function getGreeting(name) {
  const hr = new Date().getHours();
  const base = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return name ? `${base}, ${name}` : base;
}

export default function FsoTrackerPage() {
  const { user } = useAuth();
  const [tracker, setTracker] = useState(null);
  const [linkedQuizzes, setLinkedQuizzes] = useState({});
  const [unitAnalytics, setUnitAnalytics] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [undoStack, setUndoStack] = useState([]);
  const [partTab, setPartTab] = useState('ALL'); // 'ALL' | 'A' | 'B'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [expandedUnits, setExpandedUnits] = useState(() => new Set(['food-laws']));
  const [editingTopic, setEditingTopic] = useState(null); // { id, name, part, progress }
  const [caMonth, setCaMonth] = useState(String(new Date().getMonth() + 1));
  const [caYear, setCaYear] = useState(String(new Date().getFullYear()));
  const [importPreview, setImportPreview] = useState(null);
  const [statusBanner, setStatusBanner] = useState('');

  const fileInputRef = useRef(null);

  const loadTracker = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/fso-tracker');
      setTracker(res.state);
      setLinkedQuizzes(res.linkedQuizzes || {});
      setUnitAnalytics(res.unitAnalytics || {});
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTracker();
  }, [loadTracker]);

  const persistState = useCallback(async (nextState, undoLabel = 'update') => {
    setTracker((prev) => {
      if (prev) {
        setUndoStack((stack) => [...stack.slice(-19), { state: prev, label: undoLabel }]);
      }
      return nextState;
    });
    setSaving(true);
    try {
      await apiFetch('/api/fso-tracker', {
        method: 'PUT',
        body: JSON.stringify(nextState),
      });
    } finally {
      setSaving(false);
    }
  }, []);

  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setTracker(last.state);
    setSaving(true);
    try {
      await apiFetch('/api/fso-tracker', {
        method: 'PUT',
        body: JSON.stringify(last.state),
      });
      setStatusBanner(`Undid ${last.label}.`);
    } finally {
      setSaving(false);
    }
  }, [undoStack]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = e.target?.tagName;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || editingTopic) return;
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, undoStack.length, editingTopic]);

  const getUnitItems = useCallback(
    (unit) => {
      if (!tracker) return [];
      if (unit.dynamic) {
        return [...(tracker.currentAffairs || [])]
          .sort((a, b) => b.year - a.year || b.month - a.month)
          .map((entry) => ({
            ...entry,
            name: new Date(entry.year, entry.month - 1, 1).toLocaleDateString(undefined, {
              month: 'long',
              year: 'numeric',
            }),
            dynamic: true,
          }));
      }
      return unit.subtopics.map((name, idx) => {
        const id = `${unit.id}-${idx + 1}`;
        return {
          id,
          name,
          dynamic: false,
          ...(tracker.progress?.[id] || DEFAULT_PROGRESS),
        };
      });
    },
    [tracker]
  );

  const getUnitStatus = useCallback(
    (unit) => {
      const items = getUnitItems(unit);
      if (!items.length) return 'remaining';
      if (items.every((i) => i.status === 'completed')) return 'completed';
      if (items.every((i) => i.status === 'skip')) return 'skip';
      if (items.some((i) => i.status === 'doing' || i.status === 'completed')) return 'doing';
      return 'remaining';
    },
    [getUnitItems]
  );

  const metrics = useMemo(() => {
    if (!tracker) return null;
    const calc = (part) => {
      const units = FSO_UNITS.filter((u) => !part || u.part === part);
      let coveredMarks = 0;
      let excludedMarks = 0;
      let completedUnits = 0;
      let firstRev = 0;
      let secondRev = 0;
      let pyq = 0;
      let test = 0;

      for (const u of units) {
        const st = getUnitStatus(u);
        if (st === 'completed') {
          coveredMarks += u.marks;
          completedUnits += 1;
        } else if (st === 'skip') {
          excludedMarks += u.marks;
        }
        const ch = tracker.chapters?.[u.id] || DEFAULT_CHAPTER;
        if (ch.firstRevision) firstRev += 1;
        if (ch.secondRevision) secondRev += 1;
        if (ch.pyq) pyq += 1;
        if (ch.test) test += 1;
      }

      const totalMarks = part === 'A' ? 90 : part === 'B' ? 120 : 210;
      const remainingMarks = Math.max(0, totalMarks - coveredMarks - excludedMarks);
      return {
        totalUnits: units.length,
        completedUnits,
        totalMarks,
        coveredMarks,
        remainingMarks,
        firstRev,
        secondRev,
        pyq,
        test,
      };
    };

    return {
      all: calc(null),
      A: calc('A'),
      B: calc('B'),
    };
  }, [tracker, getUnitStatus]);

  const setChapterFlag = (unitId, field, checked) => {
    const next = {
      ...tracker,
      chapters: {
        ...tracker.chapters,
        [unitId]: {
          ...DEFAULT_CHAPTER,
          ...(tracker.chapters?.[unitId] || {}),
          [field]: checked,
        },
      },
    };
    persistState(next, `${field} toggle`);
  };

  const setUnitAllStatus = (unit, status) => {
    const items = getUnitItems(unit);
    if (unit.dynamic) {
      const nextCa = (tracker.currentAffairs || []).map((e) => ({ ...e, status }));
      persistState({ ...tracker, currentAffairs: nextCa }, `unit status (${unit.title})`);
      return;
    }
    const nextProgress = { ...tracker.progress };
    for (const item of items) {
      nextProgress[item.id] = {
        ...DEFAULT_PROGRESS,
        ...(nextProgress[item.id] || {}),
        status,
      };
    }
    persistState({ ...tracker, progress: nextProgress }, `unit status (${unit.title})`);
  };

  const setTopicStatus = (topicId, status, isDynamic) => {
    if (isDynamic) {
      const nextCa = (tracker.currentAffairs || []).map((e) =>
        e.id === topicId ? { ...e, status } : e
      );
      persistState({ ...tracker, currentAffairs: nextCa }, 'Current Affairs status');
      return;
    }
    const nextProgress = {
      ...tracker.progress,
      [topicId]: {
        ...DEFAULT_PROGRESS,
        ...(tracker.progress?.[topicId] || {}),
        status,
      },
    };
    persistState({ ...tracker, progress: nextProgress }, 'topic status');
  };

  const handleSaveTopicDetails = (e) => {
    e.preventDefault();
    if (!editingTopic) return;
    const { id, isDynamic, progress } = editingTopic;
    if (isDynamic) {
      const nextCa = (tracker.currentAffairs || []).map((entry) =>
        entry.id === id
          ? {
              ...entry,
              status: progress.status,
              lectures: Number(progress.lectures) || 0,
              note: progress.note || '',
            }
          : entry
      );
      persistState({ ...tracker, currentAffairs: nextCa }, 'topic note');
    } else {
      const nextProgress = {
        ...tracker.progress,
        [id]: {
          status: progress.status,
          lectures: Number(progress.lectures) || 0,
          note: progress.note || '',
        },
      };
      persistState({ ...tracker, progress: nextProgress }, 'topic note');
    }
    setEditingTopic(null);
  };

  const handleAddCurrentAffairs = (e) => {
    e.preventDefault();
    const m = Number(caMonth);
    const y = Number(caYear);
    if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y < 1900) return;
    const id = `current-affairs-${y}-${String(m).padStart(2, '0')}`;
    if ((tracker.currentAffairs || []).some((entry) => entry.id === id)) {
      setStatusBanner('That Current Affairs month and year is already added.');
      return;
    }
    const nextCa = [
      ...(tracker.currentAffairs || []),
      { id, month: m, year: y, status: 'completed', lectures: 0, note: '' },
    ];
    persistState({ ...tracker, currentAffairs: nextCa }, 'Current Affairs entry');
    setStatusBanner('Added Current Affairs month.');
  };

  const handleExportBackup = () => {
    const envelope = {
      format: 'fso-tracker-backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: tracker,
    };
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FSO-Tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFileSelect = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const data = parsed?.format === 'fso-tracker-backup' && parsed?.data ? parsed.data : parsed;
      if (!data || typeof data !== 'object') throw new Error('Unrecognized FSO Tracker JSON.');
      setImportPreview({
        raw: parsed,
        exportedAt: parsed?.exportedAt ? new Date(parsed.exportedAt).toLocaleString() : 'Backup file',
        trackedCount: Object.keys(data.progress || {}).length,
        completedCount: Object.values(data.progress || {}).filter((p) => p.status === 'completed')
          .length,
        caCount: (data.currentAffairs || []).length,
        examDate: data.settings?.examDate || 'Not set',
      });
    } catch (err) {
      setStatusBanner(`Import failed: ${err.message}`);
    }
  };

  const confirmImportBackup = async () => {
    if (!importPreview) return;
    const res = await apiFetch('/api/fso-tracker/import', {
      method: 'POST',
      body: JSON.stringify({ backup: importPreview.raw }),
    });
    setTracker(res.state);
    setImportPreview(null);
    setStatusBanner('FSO Tracker backup imported & synced to SQLite.');
  };

  const visibleUnits = useMemo(() => {
    if (!tracker) return [];
    const q = search.trim().toLowerCase();
    return FSO_UNITS.filter((u) => {
      if (partTab !== 'ALL' && u.part !== partTab) return false;
      const uStatus = getUnitStatus(u);
      if (statusFilter !== 'ALL' && uStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        u.title.toLowerCase().includes(q) ||
        u.subtopics.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [tracker, partTab, statusFilter, search, getUnitStatus]);

  if (loading || !tracker || !metrics) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-500">
        Loading FSO Syllabus Tracker…
      </div>
    );
  }

  const dailyQuote = DAILY_QUOTES[new Date().getDate() % DAILY_QUOTES.length];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Top Greeting & Controls */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-700">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-widest text-indigo-600 dark:text-[#8bbb9b]">
            Food Safety Officer Syllabus Tracker
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {getGreeting(tracker.settings?.personalName || user?.username)}
          </h1>
          <p className="mt-1 text-xs italic text-slate-500 dark:text-slate-400">
            “{dailyQuote}”
          </p>
          <p className="mt-1 text-xs font-semibold text-indigo-600 dark:text-[#8bbb9b]">
            {metrics.all.completedUnits} / {metrics.all.totalUnits} units completed ·{' '}
            {metrics.all.coveredMarks} / {metrics.all.totalMarks} marks covered
            {saving && ' · Saving…'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900"
          >
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
          >
            <Upload className="h-3.5 w-3.5" /> Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportFileSelect}
          />
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#8bbb9b] dark:text-[#171d19]"
          >
            <Download className="h-3.5 w-3.5" /> Export Backup
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="mb-5 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-800 dark:border-slate-700 dark:bg-indigo-950 dark:text-[#8bbb9b]">
          <span>{statusBanner}</span>
          <button type="button" onClick={() => setStatusBanner('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Target Dates & Overview Cards */}
      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_2fr]">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
              <Calendar className="h-3 w-3" /> Exam Date
            </label>
            <input
              type="date"
              value={tracker.settings?.examDate || ''}
              onChange={(e) =>
                persistState(
                  {
                    ...tracker,
                    settings: { ...tracker.settings, examDate: e.target.value },
                  },
                  'exam date'
                )
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-1.5 text-[11px] font-semibold text-indigo-600 dark:text-[#8bbb9b]">
              {getDaysRemainingText(tracker.settings?.examDate)}
            </div>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
              <Target className="h-3 w-3" /> Target Completion
            </label>
            <input
              type="date"
              value={tracker.settings?.completionDate || ''}
              onChange={(e) =>
                persistState(
                  {
                    ...tracker,
                    settings: { ...tracker.settings, completionDate: e.target.value },
                  },
                  'completion date'
                )
              }
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="mt-1.5 text-[11px] font-semibold text-indigo-600 dark:text-[#8bbb9b]">
              {getDaysRemainingText(tracker.settings?.completionDate)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MetricBox
            label="Covered Marks"
            value={`${metrics.all.coveredMarks} / 210`}
            sub={`A: ${metrics.A.coveredMarks}/90 · B: ${metrics.B.coveredMarks}/120`}
          />
          <MetricBox
            label="Completed Units"
            value={`${metrics.all.completedUnits} / ${metrics.all.totalUnits}`}
            sub={`${metrics.all.remainingMarks} marks remaining`}
          />
          <MetricBox
            label="Revisions (1st / 2nd)"
            value={`${metrics.all.firstRev} / ${metrics.all.secondRev}`}
            sub={`Out of ${metrics.all.totalUnits} units`}
          />
          <MetricBox
            label="PYQ / Test Done"
            value={`${metrics.all.pyq} / ${metrics.all.test}`}
            sub="Chapter practice checks"
          />
        </div>
      </div>

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex gap-1.5">
          {[
            ['ALL', 'All Units (210 Marks)'],
            ['A', 'Part A (90 Marks)'],
            ['B', 'Part B (120 Marks)'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPartTab(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                partTab === k
                  ? 'bg-indigo-600 text-white dark:bg-[#8bbb9b] dark:text-[#171d19]'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search units or subtopics..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Statuses</option>
          <option value="remaining">Remaining</option>
          <option value="doing">In Progress</option>
          <option value="completed">Completed</option>
          <option value="skip">Skipped</option>
        </select>
      </div>

      {/* Syllabus Units Accordion */}
      <div className="space-y-3">
        {visibleUnits.map((unit) => {
          const isOpen = expandedUnits.has(unit.id);
          const items = getUnitItems(unit);
          const uStatus = getUnitStatus(unit);
          const chapter = tracker.chapters?.[unit.id] || DEFAULT_CHAPTER;
          const matches = linkedQuizzes[unit.id] || [];
          const primaryQuiz = matches[0];
          const analytics = unitAnalytics[unit.id];
          const doneCount = items.filter((i) => i.status === 'completed').length;

          return (
            <div
              key={unit.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedUnits((prev) => {
                      const next = new Set(prev);
                      if (next.has(unit.id)) next.delete(unit.id);
                      else next.add(unit.id);
                      return next;
                    })
                  }
                  className="flex flex-1 items-center gap-2.5 text-left"
                >
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700 dark:bg-indigo-950 dark:text-[#8bbb9b]">
                        Part {unit.part} · {unit.marks} Marks
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {unit.title}
                      </span>
                      {uStatus === 'completed' && (
                        <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-[#8bbb9b]" />
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {doneCount}/{items.length} subtopics completed
                      </span>
                      {analytics && analytics.attempted > 0 && (
                        <span className="font-mono font-semibold text-indigo-600 dark:text-[#8bbb9b]">
                          Quiz Accuracy: {analytics.accuracy}% ({analytics.attempted} Qs)
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {/* Chapter-level Checkboxes + Quiz Link */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium">
                    {[
                      ['firstRevision', '1st Rev'],
                      ['secondRevision', '2nd Rev'],
                      ['pyq', 'PYQ'],
                      ['test', 'Test'],
                    ].map(([field, label]) => (
                      <label key={field} className="flex cursor-pointer items-center gap-1">
                        <input
                          type="checkbox"
                          checked={Boolean(chapter[field])}
                          onChange={(e) => setChapterFlag(unit.id, field, e.target.checked)}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>

                  {primaryQuiz && (
                    <Link
                      to={`/quiz/${primaryQuiz.quizId}/setup?subject=${encodeURIComponent(
                        primaryQuiz.subject
                      )}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 dark:bg-[#8bbb9b] dark:text-[#171d19]"
                    >
                      <Play className="h-3 w-3" /> Practice ({primaryQuiz.questionCount} Qs)
                    </Link>
                  )}
                </div>
              </div>

              {isOpen && (
                <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/30">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      Quick-mark entire unit:
                    </span>
                    <div className="flex gap-1.5">
                      {['remaining', 'completed', 'skip'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setUnitAllStatus(unit, st)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold capitalize hover:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                        >
                          Mark all {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  {unit.dynamic && (
                    <form
                      onSubmit={handleAddCurrentAffairs}
                      className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <select
                        value={caMonth}
                        onChange={(e) => setCaMonth(e.target.value)}
                        className="rounded-md border border-slate-200 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                      >
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {new Date(2026, i, 1).toLocaleDateString(undefined, { month: 'long' })}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={2020}
                        max={2035}
                        value={caYear}
                        onChange={(e) => setCaYear(e.target.value)}
                        className="w-20 rounded-md border border-slate-200 px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1 font-semibold text-white dark:bg-[#8bbb9b] dark:text-[#171d19]"
                      >
                        <Plus className="h-3 w-3" /> Add Month
                      </button>
                    </form>
                  )}

                  <div className="space-y-2">
                    {items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex-1 min-w-[200px]">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {item.name}
                          </div>
                          {(item.lectures > 0 || item.note) && (
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {item.lectures > 0 && `Lectures left: ${item.lectures}`}
                              {item.lectures > 0 && item.note && ' · '}
                              {item.note && `Note: ${item.note}`}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={item.status}
                            onChange={(e) =>
                              setTopicStatus(item.id, e.target.value, item.dynamic)
                            }
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800"
                          >
                            {FSO_STATUS_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() =>
                              setEditingTopic({
                                id: item.id,
                                name: item.name,
                                isDynamic: item.dynamic,
                                progress: {
                                  status: item.status,
                                  lectures: item.lectures || 0,
                                  note: item.note || '',
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            <FileText className="h-3 w-3" /> Note
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Topic Note / Lectures Modal */}
      {editingTopic && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveTopicDetails}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-sm font-bold">{editingTopic.name}</h3>
            <div>
              <label className="mb-1 block text-xs font-semibold">Status</label>
              <select
                value={editingTopic.progress.status}
                onChange={(e) =>
                  setEditingTopic((p) => ({
                    ...p,
                    progress: { ...p.progress, status: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {FSO_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Remaining Lectures</label>
              <input
                type="number"
                min={0}
                value={editingTopic.progress.lectures}
                onChange={(e) =>
                  setEditingTopic((p) => ({
                    ...p,
                    progress: { ...p.progress, lectures: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Study Note</label>
              <textarea
                rows={3}
                value={editingTopic.progress.note}
                onChange={(e) =>
                  setEditingTopic((p) => ({
                    ...p,
                    progress: { ...p.progress, note: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTopic(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white dark:bg-[#8bbb9b] dark:text-[#171d19]"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Preview Modal */}
      {importPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-base font-bold">Import FSO Tracker Backup</h3>
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">
              <p>
                <strong>Exported:</strong> {importPreview.exportedAt}
              </p>
              <p>
                <strong>Subtopics tracked:</strong> {importPreview.trackedCount} (
                {importPreview.completedCount} completed)
              </p>
              <p>
                <strong>Current Affairs entries:</strong> {importPreview.caCount}
              </p>
              <p>
                <strong>Exam date:</strong> {importPreview.examDate}
              </p>
            </div>
            <p className="text-xs text-slate-500">
              Importing will replace your current FSO Tracker progress in SQLite.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmImportBackup}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white dark:bg-[#8bbb9b] dark:text-[#171d19]"
              >
                Confirm Import
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricBox({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="mt-1.5 font-mono text-lg font-bold text-indigo-600 dark:text-[#8bbb9b]">
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{sub}</div>
    </div>
  );
}
