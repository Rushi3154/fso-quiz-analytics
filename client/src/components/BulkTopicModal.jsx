import { useEffect, useState } from 'react';
import { X, Search, CheckSquare, Square, Tags } from 'lucide-react';
import { apiFetch } from '../lib/api';

export default function BulkTopicModal({ quiz, onClose, onUpdated }) {
  const [questions, setQuestions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [applyToAllFiltered, setApplyToAllFiltered] = useState(false);

  const [newSubject, setNewSubject] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newDifficulty, setNewDifficulty] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadQuestions = async (page = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '25',
        subject: subjectFilter,
        search,
      });
      const data = await apiFetch(`/api/quizzes/${quiz.id}/questions?${params}`);
      setQuestions(data.questions);
      setPagination(data.pagination);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions(1);
  }, [quiz.id, subjectFilter]);

  const toggleSelect = (id) => {
    setApplyToAllFiltered(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllOnPage = () => {
    setApplyToAllFiltered(false);
    const allSelected = questions.every((q) => selectedIds.has(q.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        questions.forEach((q) => next.delete(q.id));
      } else {
        questions.forEach((q) => next.add(q.id));
      }
      return next;
    });
  };

  const handleApplyBulk = async (e) => {
    e.preventDefault();
    if (!newSubject.trim() && !newTopic.trim() && !newDifficulty) {
      setStatusMsg('Enter at least one new Subject, Topic, or Difficulty value.');
      return;
    }
    if (!applyToAllFiltered && selectedIds.size === 0) {
      setStatusMsg('Select at least one question or check "Apply to all matching filter".');
      return;
    }

    setLoading(true);
    setStatusMsg('');
    try {
      const body = applyToAllFiltered
        ? {
            quizId: quiz.id,
            filterSubject: subjectFilter,
            updates: {
              ...(newSubject.trim() ? { subject: newSubject.trim() } : {}),
              ...(newTopic.trim() ? { topic: newTopic.trim() } : {}),
              ...(newDifficulty ? { difficulty: newDifficulty } : {}),
            },
          }
        : {
            questionIds: Array.from(selectedIds),
            updates: {
              ...(newSubject.trim() ? { subject: newSubject.trim() } : {}),
              ...(newTopic.trim() ? { topic: newTopic.trim() } : {}),
              ...(newDifficulty ? { difficulty: newDifficulty } : {}),
            },
          };

      const res = await apiFetch('/api/quizzes/questions/bulk', {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setStatusMsg(`Updated ${res.updatedCount} question(s).`);
      setSelectedIds(new Set());
      setApplyToAllFiltered(false);
      await loadQuestions(pagination.page);
      onUpdated?.();
    } catch (err) {
      setStatusMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Tags className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-lg font-bold">Bulk Subject & Topic Editor</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">{quiz.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="ALL">All Subjects</option>
            {(quiz.subjects || []).map((s) => (
              <option key={s.subject} value={s.subject}>
                {s.subject} ({s.count})
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadQuestions(1)}
              placeholder="Search question text or topic (press Enter)..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <button
            type="button"
            onClick={() => loadQuestions(1)}
            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-700"
          >
            Filter
          </button>
        </div>

        {/* Bulk Action Form */}
        <form
          onSubmit={handleApplyBulk}
          className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-indigo-50/60 px-6 py-3 dark:border-slate-800 dark:bg-indigo-950/30"
        >
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              New Subject
            </label>
            <input
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="Leave blank to keep"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              New Topic
            </label>
            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Leave blank to keep"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Difficulty
            </label>
            <select
              value={newDifficulty}
              onChange={(e) => setNewDifficulty(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Keep existing</option>
              <option value="Easy">Easy</option>
              <option value="Medium">Medium</option>
              <option value="Hard">Hard</option>
            </select>
          </div>

          <label className="flex items-center gap-1.5 pb-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={applyToAllFiltered}
              onChange={(e) => setApplyToAllFiltered(e.target.checked)}
            />
            Apply to all {pagination.total} matching
          </label>

          <button
            type="submit"
            disabled={loading}
            className="ml-auto rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Update {applyToAllFiltered ? pagination.total : selectedIds.size} Selected
          </button>
        </form>

        {statusMsg && (
          <div className="border-b border-slate-200 bg-emerald-50 px-6 py-2 text-xs font-semibold text-emerald-700 dark:border-slate-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            {statusMsg}
          </div>
        )}

        {/* Questions Table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                <th className="w-10 px-4 py-2.5">
                  <button type="button" onClick={toggleAllOnPage}>
                    {questions.length > 0 && questions.every((q) => selectedIds.has(q.id)) ? (
                      <CheckSquare className="h-4 w-4 text-indigo-600" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                  </button>
                </th>
                <th className="px-3 py-2.5">Question</th>
                <th className="px-3 py-2.5">Subject</th>
                <th className="px-3 py-2.5">Topic</th>
                <th className="px-3 py-2.5">Difficulty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {questions.map((q) => {
                const checked = applyToAllFiltered || selectedIds.has(q.id);
                return (
                  <tr
                    key={q.id}
                    onClick={() => toggleSelect(q.id)}
                    className={`cursor-pointer transition-colors ${
                      checked
                        ? 'bg-indigo-50/50 dark:bg-indigo-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-indigo-600" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-400" />
                      )}
                    </td>
                    <td className="max-w-md px-3 py-2.5 text-slate-800 dark:text-slate-200">
                      <div className="line-clamp-2">{q.question_text}</div>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-indigo-700 dark:text-indigo-300">
                      {q.subject}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{q.topic}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800">
                        {q.difficulty}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-3 text-xs dark:border-slate-800">
          <span className="text-slate-500">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} questions)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => loadQuestions(pagination.page - 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadQuestions(pagination.page + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
