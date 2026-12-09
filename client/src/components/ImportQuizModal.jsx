import { useState } from 'react';
import { X, Upload, Plus, Trash2, FileCode2, FilePlus2 } from 'lucide-react';
import { apiFetch } from '../lib/api';

const EMPTY_QUESTION = () => ({
  subject: 'General',
  topic: 'General',
  difficulty: 'Medium',
  question_text: '',
  options: ['', '', '', ''],
  correct_option: 0,
  explanation: '',
});

export default function ImportQuizModal({ onClose, onSuccess }) {
  const [tab, setTab] = useState('import'); // 'import' | 'manual'
  const [file, setFile] = useState(null);
  const [importTitle, setImportTitle] = useState('');
  const [defaultSubject, setDefaultSubject] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Manual quiz fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [positiveMarks, setPositiveMarks] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0.25);
  const [questions, setQuestions] = useState([EMPTY_QUESTION()]);

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose an .html or .json quiz file.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (importTitle.trim()) formData.append('title', importTitle.trim());
      if (defaultSubject.trim()) formData.append('defaultSubject', defaultSubject.trim());

      const data = await apiFetch('/api/quizzes/import', {
        method: 'POST',
        body: formData,
      });
      onSuccess?.(data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a quiz title.');
      return;
    }
    const validQuestions = questions.filter(
      (q) => q.question_text.trim() && q.options.filter((o) => o.trim()).length >= 2
    );
    if (validQuestions.length === 0) {
      setError('Add at least one complete question with at least 2 options.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        positive_marks: Number(positiveMarks),
        negative_marks: Number(negativeMarks),
        questions: validQuestions.map((q) => ({
          ...q,
          options: q.options.map((o) => o.trim()).filter(Boolean),
        })),
      };
      const data = await apiFetch('/api/quizzes', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSuccess?.(data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateQuestion = (idx, patch) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx, optIdx, val) => {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx
          ? { ...q, options: q.options.map((o, j) => (j === optIdx ? val : o)) }
          : q
      )
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold">Import or Create Quiz</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload HTML / JSON quiz files or author a custom quiz directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 px-6 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setTab('import');
              setError('');
            }}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              tab === 'import'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileCode2 className="h-4 w-4" />
            Upload HTML / JSON File
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('manual');
              setError('');
            }}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
              tab === 'manual'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FilePlus2 className="h-4 w-4" />
            Manual Quiz Author
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {tab === 'import' ? (
            <form onSubmit={handleImportSubmit} className="space-y-4">
              <div className="rounded-xl border-2 border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
                <Upload className="mx-auto mb-2 h-8 w-8 text-indigo-500" />
                <label className="block cursor-pointer">
                  <span className="text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                    Choose an .html or .json quiz file
                  </span>
                  <input
                    type="file"
                    accept=".html,.htm,.json"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Supports DB / PDF_BANK / demoBank HTML quizzes, generic HTML, and JSON banks.
                </p>
                {file && (
                  <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    Selected: {file.name} ({(file.size / 1024).toFixed(1)} KB)
                  </div>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Custom Quiz Title (optional)
                  </label>
                  <input
                    type="text"
                    value={importTitle}
                    onChange={(e) => setImportTitle(e.target.value)}
                    placeholder="Auto-detected from file"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Fallback Subject (if absent in file)
                  </label>
                  <input
                    type="text"
                    value={defaultSubject}
                    onChange={(e) => setDefaultSubject(e.target.value)}
                    placeholder="e.g. General Studies"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? 'Importing…' : 'Import Quiz'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Quiz Title *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Polity Fundamental Rights Practice"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Description</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Brief scope of this quiz"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Default + Marks</label>
                  <input
                    type="number"
                    step="0.25"
                    value={positiveMarks}
                    onChange={(e) => setPositiveMarks(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Default - Marks</label>
                  <input
                    type="number"
                    step="0.25"
                    value={negativeMarks}
                    onChange={(e) => setNegativeMarks(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">Questions ({questions.length})</h3>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, EMPTY_QUESTION()])}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Question
                  </button>
                </div>

                {questions.map((q, qIdx) => (
                  <div
                    key={qIdx}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        Question #{qIdx + 1}
                      </span>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQuestions((prev) => prev.filter((_, i) => i !== qIdx))
                          }
                          className="text-rose-600 hover:text-rose-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        type="text"
                        placeholder="Subject"
                        value={q.subject}
                        onChange={(e) => updateQuestion(qIdx, { subject: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="Topic"
                        value={q.topic}
                        onChange={(e) => updateQuestion(qIdx, { topic: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <select
                        value={q.difficulty}
                        onChange={(e) => updateQuestion(qIdx, { difficulty: e.target.value })}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="Easy">Easy</option>
                        <option value="Medium">Medium</option>
                        <option value="Hard">Hard</option>
                      </select>
                    </div>

                    <textarea
                      rows={2}
                      placeholder="Question text..."
                      value={q.question_text}
                      onChange={(e) => updateQuestion(qIdx, { question_text: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />

                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correct_option === optIdx}
                            onChange={() => updateQuestion(qIdx, { correct_option: optIdx })}
                            title="Mark as correct answer"
                          />
                          <input
                            type="text"
                            placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                            value={opt}
                            onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      ))}
                    </div>

                    <textarea
                      rows={2}
                      placeholder="Explanation..."
                      value={q.explanation}
                      onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {loading ? 'Creating…' : 'Create Quiz'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
