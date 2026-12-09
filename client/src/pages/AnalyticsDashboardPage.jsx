import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ScatterChart,
  Scatter,
  ZAxis,
  ReferenceLine,
  Cell,
  LineChart,
  Line,
} from 'recharts';
import {
  Target,
  CheckCircle2,
  Award,
  Clock,
  TrendingUp,
  AlertCircle,
  Download,
  Printer,
  Zap,
  ChevronRight,
  BarChart3,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

const QUADRANT_COLORS = {
  Mastered: '#2f7652',
  'Needs Speed': '#946521',
  'Careless / Guessing': '#c47a2c',
  'Critical Gap': '#a94c4c',
};

export default function AnalyticsDashboardPage({ onAttemptChanged }) {
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [quizzes, setQuizzes] = useState([]);
  const [datePreset, setDatePreset] = useState('all'); // '7d' | '30d' | '90d' | 'all' | 'custom'
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [quizFilter, setQuizFilter] = useState('ALL');
  const [drillSubject, setDrillSubject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generatingDrill, setGeneratingDrill] = useState(false);

  useEffect(() => {
    apiFetch('/api/quizzes')
      .then((res) => setQuizzes(res.quizzes || []))
      .catch(() => {});
  }, []);

  const computePresetDates = (preset) => {
    if (preset === 'all') return { from: '', to: '' };
    if (preset === 'custom') return { from: fromDate, to: toDate };
    const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    return {
      from: start.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    };
  };

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const { from, to } = computePresetDates(datePreset);
        const params = new URLSearchParams();
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        if (subjectFilter !== 'ALL') params.set('subject', subjectFilter);
        if (quizFilter !== 'ALL') params.set('quizId', quizFilter);

        const res = await apiFetch(`/api/analytics/dashboard?${params}`);
        if (!active) return;
        setData(res);
        if (res.subjectStats?.length > 0) {
          setDrillSubject((prev) => {
            if (prev && res.subjectStats.some((s) => s.subject === prev.subject)) {
              return res.subjectStats.find((s) => s.subject === prev.subject);
            }
            return res.subjectStats[0];
          });
        } else {
          setDrillSubject(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [datePreset, fromDate, toDate, subjectFilter, quizFilter]);

  const handleExportCsv = async () => {
    const { from, to } = computePresetDates(datePreset);
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (subjectFilter !== 'ALL') params.set('subject', subjectFilter);
    if (quizFilter !== 'ALL') params.set('quizId', quizFilter);

    const blob = await apiFetch(`/api/analytics/export/csv?${params}`);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'quiz-analytics-report.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateTargetedDrill = async (weakTopic = null) => {
    if (!data?.weaknesses?.length) return;
    setGeneratingDrill(true);
    try {
      const targetTopics = weakTopic ? [weakTopic] : data.weaknesses.slice(0, 5);
      const qIds = [
        ...new Set(targetTopics.flatMap((t) => t.weakQuestionIds || [])),
      ].slice(0, 30);

      if (qIds.length > 0) {
        const res = await apiFetch('/api/attempts', {
          method: 'POST',
          body: JSON.stringify({
            questionIds: qIds,
            customTitle: weakTopic
              ? `[Drill] ${weakTopic.topic}`
              : '[Drill] Targeted Weakness Drill',
            mode: 'practice',
            shuffle: true,
          }),
        });
        onAttemptChanged?.();
        navigate(`/attempt/${res.attemptId}`);
      }
    } finally {
      setGeneratingDrill(false);
    }
  };

  const kpis = data?.kpis;
  const hasData = (kpis?.completedAttemptsCount || 0) > 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Header & Exports */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Subject Performance Analytics</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Diagnostic mastery, speed-accuracy modeling, and longitudinal progress tracking
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!hasData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!hasData}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-indigo-600"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF Report
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['all', 'All Time'],
            ['7d', '7 Days'],
            ['30d', '30 Days'],
            ['90d', '90 Days'],
            ['custom', 'Custom'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDatePreset(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                datePreset === key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
            />
            <span>to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        )}

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Subjects</option>
          {(data?.availableSubjects || []).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={quizFilter}
          onChange={(e) => setQuizFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="ALL">All Quizzes</option>
          {quizzes.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Computing analytics…</div>
      ) : !hasData ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <BarChart3 className="mx-auto mb-3 h-10 w-10 text-indigo-500" />
          <h2 className="text-lg font-bold">No completed quiz attempts in this range</h2>
          <p className="mt-1 text-sm text-slate-500">
            Complete at least one quiz attempt to populate your Subject Analytics Dashboard.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Go to Quiz Library
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Executive KPI Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <KpiCard
              icon={Target}
              label="Cumulative Accuracy"
              value={`${kpis.cumulativeAccuracy}%`}
              sub={`${kpis.completedAttemptsCount} completed test(s)`}
              accent="text-indigo-600 dark:text-indigo-400"
            />
            <KpiCard
              icon={CheckCircle2}
              label="Questions Attempted"
              value={kpis.totalQuestionsAttempted.toLocaleString()}
              sub={`${kpis.totalQuestionsEncountered} total seen`}
              accent="text-emerald-600 dark:text-emerald-400"
            />
            <KpiCard
              icon={Award}
              label="Average Score"
              value={String(kpis.averageScore)}
              sub={`${kpis.averageScorePercentage}% of max`}
              accent="text-sky-600 dark:text-sky-400"
            />
            <KpiCard
              icon={Clock}
              label="Avg Time / Question"
              value={`${kpis.averageTimePerQuestion}s`}
              sub="Silent per-item pace"
              accent="text-amber-600 dark:text-amber-400"
            />
            <KpiCard
              icon={TrendingUp}
              label="Strongest Subject"
              value={kpis.strongestSubject ? `${kpis.strongestSubject.accuracy}%` : '—'}
              sub={kpis.strongestSubject?.subject || 'N/A'}
              accent="text-emerald-600 dark:text-emerald-400"
            />
            <KpiCard
              icon={AlertCircle}
              label="Weakest Subject"
              value={kpis.weakestSubject ? `${kpis.weakestSubject.accuracy}%` : '—'}
              sub={kpis.weakestSubject?.subject || 'N/A'}
              accent="text-rose-600 dark:text-rose-400"
            />
          </div>

          {/* Row 2: Radar + Longitudinal Progress */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* 2. Subject Mastery Radar Chart */}
            <section className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold">Subject Mastery Radar</h2>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Accuracy (%) balance across subjects
              </p>
              <div className="h-72 w-full">
                {data.radarData.length < 3 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
                    <p className="mb-2">
                      Radar chart renders best with 3+ subjects ({data.radarData.length}{' '}
                      recorded).
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {data.radarData.map((r) => (
                        <span
                          key={r.fullSubject}
                          className="rounded-lg bg-indigo-50 px-3 py-1.5 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                        >
                          {r.fullSubject}: {r.accuracy}%
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={data.radarData}>
                      <PolarGrid stroke="#cbd5e1" />
                      <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                      <Radar
                        name="Accuracy %"
                        dataKey="accuracy"
                        stroke="#28664f"
                        fill="#28664f"
                        fillOpacity={0.35}
                      />
                      <Tooltip formatter={(v) => [`${v}%`, 'Accuracy']} />
                    </RadarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            {/* 5. Longitudinal Progress Line Chart */}
            <section className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-bold">Longitudinal Progress Trajectory</h2>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Score (%) & Accuracy (%) across sequential attempts
              </p>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.longitudinalProgress}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                    <Tooltip
                      labelFormatter={(label, payload) =>
                        payload?.[0]?.payload
                          ? `${label} · ${payload[0].payload.quizTitle} (${payload[0].payload.dateShort})`
                          : label
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line
                      type="monotone"
                      dataKey="accuracyPercentage"
                      name="Accuracy %"
                      stroke="#2f7652"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="scorePercentage"
                      name="Score %"
                      stroke="#28664f"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* 3. Subject & Topic Breakdown (Stacked Horizontal Bar + Drill-Down) */}
          <section className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">
                  Subject & Topic Breakdown (Click Subject Bar to Drill Down)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Correct, Incorrect, and Skipped distribution
                </p>
              </div>
              {drillSubject && (
                <span className="rounded-lg bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  Inspecting: {drillSubject.subject}
                </span>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.subjectStats}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                    onClick={(state) => {
                      if (state?.activePayload?.[0]?.payload) {
                        setDrillSubject(state.activePayload[0].payload);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="shortSubject"
                      width={140}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar
                      dataKey="correct"
                      stackId="a"
                      fill="#2f7652"
                      name="Correct"
                      cursor="pointer"
                    />
                    <Bar
                      dataKey="incorrect"
                      stackId="a"
                      fill="#a94c4c"
                      name="Incorrect"
                      cursor="pointer"
                    />
                    <Bar
                      dataKey="skipped"
                      stackId="a"
                      fill="#8f9e95"
                      name="Skipped"
                      cursor="pointer"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Drill-down Topic Table */}
              <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Sub-Topics {drillSubject ? `in ${drillSubject.subject}` : ''}
                  </h3>
                  <div className="flex gap-1">
                    {data.subjectStats.map((s) => (
                      <button
                        key={s.subject}
                        type="button"
                        onClick={() => setDrillSubject(s)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          drillSubject?.subject === s.subject
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {s.shortSubject.slice(0, 10)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-64 flex-1 overflow-y-auto space-y-2 pr-1">
                  {(drillSubject?.topics || []).map((t) => (
                    <div
                      key={t.topic}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {t.topic}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            t.accuracy >= 60 ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {t.accuracy}%
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          ✓ {t.correct} · ✗ {t.incorrect} · – {t.skipped}
                        </span>
                        <span>Avg {t.avgTimeSeconds}s</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 4. Speed vs. Accuracy Quadrant (Scatter Plot) */}
          <section className="print-break-inside-avoid rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Speed vs. Accuracy Quadrant</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Avg Time Spent (X) vs. Accuracy % (Y) · Thresholds: 60% accuracy &{' '}
                  {data.timeThreshold}s median time
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                {Object.entries(QUADRANT_COLORS).map(([label, color]) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-0.5 dark:border-slate-700"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </span>
                ))}
              </div>
            </div>

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    dataKey="avgTimeSeconds"
                    name="Avg Time"
                    unit="s"
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="accuracy"
                    name="Accuracy"
                    unit="%"
                    domain={[0, 100]}
                    tick={{ fontSize: 11 }}
                  />
                  <ZAxis type="number" dataKey="attempted" range={[90, 320]} name="Attempted" />
                  <ReferenceLine
                    y={60}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    label={{ value: '60% Target', position: 'insideTopRight', fontSize: 11 }}
                  />
                  <ReferenceLine
                    x={data.timeThreshold}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    label={{
                      value: `${data.timeThreshold}s Pace`,
                      position: 'insideTopRight',
                      fontSize: 11,
                    }}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ payload }) => {
                      const pt = payload?.[0]?.payload;
                      if (!pt) return null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
                          <div className="font-bold">{pt.name}</div>
                          <div className="mt-1 text-slate-500">Quadrant: {pt.quadrant}</div>
                          <div className="mt-1 font-mono">
                            Accuracy: {pt.accuracy}% · Avg Time: {pt.avgTimeSeconds}s (
                            {pt.attempted} Qs)
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter data={data.speedAccuracyScatter} name="Subjects / Topics">
                    {data.speedAccuracyScatter.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={QUADRANT_COLORS[entry.quadrant] || '#4f46e5'}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 6. Weakness Diagnostic & Action Panel */}
          <section className="print-break-inside-avoid rounded-2xl border border-rose-200 bg-rose-50/40 p-6 dark:border-rose-900/60 dark:bg-rose-950/20">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-rose-900 dark:text-rose-200">
                  <Zap className="h-5 w-5 text-rose-600" />
                  Weakness Diagnostic & Action Panel
                </h2>
                <p className="text-xs text-rose-800/80 dark:text-rose-300/80">
                  Topics below 60% accuracy or suffering disproportionate negative-marking loss
                </p>
              </div>

              {data.weaknesses.length > 0 && (
                <button
                  type="button"
                  disabled={generatingDrill}
                  onClick={() => handleGenerateTargetedDrill(null)}
                  className="no-print inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
                >
                  <Zap className="h-4 w-4" />
                  {generatingDrill ? 'Assembling Drill…' : 'Generate Targeted Drill'}
                </button>
              )}
            </div>

            {data.weaknesses.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                All attempted topics are currently above 60% accuracy with healthy negative-mark control.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {data.weaknesses.map((w) => (
                  <div
                    key={`${w.subject}-${w.topic}`}
                    className="flex flex-col justify-between rounded-xl border border-rose-200 bg-white p-4 shadow-2xs dark:border-rose-900/50 dark:bg-slate-900"
                  >
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500">{w.subject}</div>
                      <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                        {w.topic}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2 font-mono text-xs">
                        <span className="rounded-md bg-rose-50 px-2 py-0.5 font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                          {w.accuracy}% Accuracy
                        </span>
                        <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                          -{w.negativeLoss} Neg Loss
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={generatingDrill || !w.weakQuestionIds?.length}
                      onClick={() => handleGenerateTargetedDrill(w)}
                      className="no-print mt-3 inline-flex items-center justify-between rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <span>Drill this topic ({w.weakQuestionIds?.length || 0} Qs)</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className={`mt-2 font-mono text-2xl font-bold ${accent}`}>{value}</div>
      <div className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" title={sub}>
        {sub}
      </div>
    </div>
  );
}
