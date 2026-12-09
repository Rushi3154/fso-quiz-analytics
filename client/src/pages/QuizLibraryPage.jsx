import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Play,
  Tags,
  Layers,
  CheckCircle2,
  Trash2,
  BookOpen,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import ImportQuizModal from '../components/ImportQuizModal';
import BulkTopicModal from '../components/BulkTopicModal';

export default function QuizLibraryPage() {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState(null);
  const [banner, setBanner] = useState('');

  const loadQuizzes = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/quizzes');
      setQuizzes(data.quizzes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuizzes();
  }, []);

  const handleDeleteQuiz = async (quiz) => {
    if (!window.confirm(`Delete "${quiz.title}" and all its questions?`)) return;
    await apiFetch(`/api/quizzes/${quiz.id}`, { method: 'DELETE' });
    loadQuizzes();
  };

  const totalQuestions = quizzes.reduce((acc, q) => acc + (q.question_count || 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quiz Library</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {quizzes.length} question bank{quizzes.length === 1 ? '' : 's'} ·{' '}
            {totalQuestions.toLocaleString()} total questions ready for practice or timed exams
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowImport(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Import / Add Quiz
        </button>
      </div>

      {banner && (
        <div className="mb-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-slate-400" />
          <h3 className="text-base font-semibold">No quizzes found</h3>
          <p className="mt-1 text-sm text-slate-500">
            Import an HTML/JSON quiz file or create one manually to begin.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((quiz) => (
            <div
              key={quiz.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    <Layers className="h-3.5 w-3.5" />
                    {quiz.question_count.toLocaleString()} Questions
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    +{quiz.positive_marks} / -{quiz.negative_marks}
                  </span>
                </div>

                <h2 className="text-base font-bold leading-snug text-slate-900 dark:text-white">
                  {quiz.title}
                </h2>
                {quiz.description && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {quiz.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {quiz.subjects.slice(0, 4).map((s) => (
                    <span
                      key={s.subject}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {s.subject} ({s.count})
                    </span>
                  ))}
                  {quiz.subjects.length > 4 && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800">
                      +{quiz.subjects.length - 4} more
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                {quiz.latest_attempt && (
                  <div className="mb-3 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      Last Accuracy: <strong>{quiz.latest_attempt.accuracy_percentage}%</strong> (
                      {quiz.user_attempt_count} attempt{quiz.user_attempt_count === 1 ? '' : 's'})
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Link
                    to={`/quiz/${quiz.id}/setup`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Configure & Start
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditingQuiz(quiz)}
                    title="Bulk Edit Subjects & Topics"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Tags className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuiz(quiz)}
                    title="Delete Quiz"
                    className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportQuizModal
          onClose={() => setShowImport(false)}
          onSuccess={(res) => {
            setBanner(
              `Successfully added "${res.quiz?.title}"${
                res.importedCount ? ` (${res.importedCount} questions)` : ''
              }.`
            );
            loadQuizzes();
          }}
        />
      )}

      {editingQuiz && (
        <BulkTopicModal
          quiz={editingQuiz}
          onClose={() => setEditingQuiz(null)}
          onUpdated={loadQuizzes}
        />
      )}
    </div>
  );
}
