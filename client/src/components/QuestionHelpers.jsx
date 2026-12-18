import { useEffect, useState } from 'react';
import { Flag, StickyNote, Save, X, Check } from 'lucide-react';
import { apiFetch } from '../lib/api';

const ERRATA_REASONS = [
  'Wrong answer key',
  'Typo / Spelling error',
  'Question unclear / incomplete',
  'Wrong explanation',
  'Duplicate question',
  'Image missing / broken',
];

export function ReportErrorModal({ question, onClose, onSubmitted }) {
  const [reason, setReason] = useState(ERRATA_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/extras/errata', {
        method: 'POST',
        body: JSON.stringify({
          questionId: question.id || question.question_id,
          reason,
          details,
        }),
      });
      setDone(true);
      onSubmitted?.();
      setTimeout(() => onClose(), 1100);
    } catch (err) {
      setError(err.message || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Flag className="h-4 w-4 text-rose-600" />
            <span>Report Question Error</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          {done ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center text-emerald-700 dark:text-emerald-300">
              <Check className="h-8 w-8" />
              <div className="text-sm font-bold">Report sent to Admin!</div>
              <div className="text-xs text-slate-500">Thank you for helping improve the question bank.</div>
            </div>
          ) : (
            <>
              <div className="line-clamp-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {question.question_text}
              </div>
              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                  {error}
                </div>
              )}
              <div>
                <label className="mb-1 block font-semibold">Issue Type</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {ERRATA_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  Details / Correct Answer (optional)
                </label>
                <textarea
                  rows={3}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Describe the typo or why another option is correct…"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {submitting ? 'Sending…' : 'Send Report'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

export function PersonalNoteBox({ questionId, initialNote = '', onSaved }) {
  const [open, setOpen] = useState(Boolean(initialNote));
  const [draft, setDraft] = useState(initialNote);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setDraft(initialNote);
    if (initialNote) setOpen(true);
  }, [initialNote]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/extras/notes/${questionId}`, {
        method: 'PUT',
        body: JSON.stringify({ note: draft }),
      });
      onSaved?.(String(questionId), res.note || '');
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="no-print mt-2 inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-amber-400 hover:bg-amber-50/50 hover:text-amber-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-amber-950/30"
      >
        <StickyNote className="h-3 w-3" /> Add Personal Note / Trick
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/20">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
          <StickyNote className="h-3.5 w-3.5" /> Personal Note / Memory Trick
        </span>
        <div className="no-print flex items-center gap-1.5">
          {savedFlash && (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">Saved!</span>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <Save className="h-3 w-3" /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      <textarea
        rows={2}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Write a shortcut, mnemonic, or reminder for this question…"
        className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-amber-500 dark:border-amber-900/60 dark:bg-slate-900"
      />
    </div>
  );
}
