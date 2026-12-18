import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Bookmark,
  Flag,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  RotateCcw,
  Save,
  Zap,
  Keyboard,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  HelpCircle,
  AlertOctagon,
} from 'lucide-react';
import { apiFetch, formatClock, getStoredAuthToken, OPTION_LETTERS } from '../lib/api';
import { ReportErrorModal } from '../components/QuestionHelpers';

const FONT_SCALE_KEY = 'fso_runner_font_scale';
const FONT_SCALES = [
  { key: 'sm', qClass: 'text-sm leading-relaxed', optClass: 'text-xs leading-relaxed', expClass: 'text-xs leading-relaxed' },
  { key: 'md', qClass: 'text-base leading-relaxed', optClass: 'text-sm leading-relaxed', expClass: 'text-sm leading-relaxed' },
  { key: 'lg', qClass: 'text-lg leading-relaxed', optClass: 'text-base leading-relaxed', expClass: 'text-base leading-relaxed' },
  { key: 'xl', qClass: 'text-xl leading-relaxed', optClass: 'text-lg leading-relaxed', expClass: 'text-base leading-relaxed' },
];

export default function QuizRunnerPage({
  onAttemptChanged,
  distractionFree = false,
  onToggleDistractionFree,
}) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [attempt, setAttempt] = useState(null);
  const [responses, setResponses] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [paused, setPaused] = useState(false);
  const [guessIds, setGuessIds] = useState(() => new Set());
  const [reportingQ, setReportingQ] = useState(null);
  const [fontScaleIdx, setFontScaleIdx] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(FONT_SCALE_KEY));
      return Number.isInteger(saved) && saved >= 0 && saved < FONT_SCALES.length ? saved : 1;
    } catch {
      return 1;
    }
  });
  const [saveState, setSaveState] = useState('Saved');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const responsesRef = useRef([]);
  const totalElapsedRef = useRef(0);
  const currentIndexRef = useRef(0);
  const dirtyIdsRef = useRef(new Set());
  const submittedRef = useRef(false);
  const advanceTimerRef = useRef(null);
  const saveInFlightRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const touchStartRef = useRef(null);
  const actionHandlersRef = useRef({});
  const pausedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Always exit distraction-free mode when leaving the quiz runner
  useEffect(() => {
    return () => {
      onToggleDistractionFree?.(false);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    };
  }, [onToggleDistractionFree]);

  useEffect(() => {
    responsesRef.current = responses;
  }, [responses]);

  useEffect(() => {
    totalElapsedRef.current = totalElapsed;
  }, [totalElapsed]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [data, guessRes] = await Promise.all([
          apiFetch(`/api/attempts/${id}`),
          apiFetch(`/api/extras/guesses/${id}`).catch(() => ({ questionIds: [] })),
        ]);
        if (!active) return;
        if (data.attempt.completed_at) {
          navigate(`/attempt/${id}/review`, { replace: true });
          return;
        }
        setAttempt(data.attempt);
        setResponses(data.attempt.responses);
        setTotalElapsed(data.attempt.total_time_seconds || 0);
        setGuessIds(new Set((guessRes.questionIds || []).map(Number)));
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      clearAdvanceTimer();
    };
  }, [id, navigate, clearAdvanceTimer]);

  const flushAutoSave = useCallback(
    async (keepalive = false) => {
      if (!attempt || attempt.completed_at || submittedRef.current) return;
      if (!keepalive && saveInFlightRef.current) {
        pendingSaveRef.current = true;
        return;
      }

      const currentResp = responsesRef.current[currentIndexRef.current];
      const idsToSave = new Set(dirtyIdsRef.current);
      if (currentResp) idsToSave.add(currentResp.question_id);

      const payloadResponses = responsesRef.current
        .filter((r) => idsToSave.has(r.question_id))
        .map((r) => ({
          questionId: r.question_id,
          selectedOption: r.selected_option,
          timeSpentSeconds: r.time_spent_seconds,
          isBookmarked: r.is_bookmarked,
          isMarkedReview: r.is_marked_review,
        }));

      if (payloadResponses.length === 0 && !keepalive) return;

      saveInFlightRef.current = true;
      setSaveState('Saving…');
      try {
        const token = getStoredAuthToken();
        const res = await fetch(`/api/attempts/${attempt.id}/progress`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: 'include',
          keepalive,
          body: JSON.stringify({
            totalTimeSeconds: totalElapsedRef.current,
            responses: payloadResponses,
          }),
        });
        if (res.ok) {
          idsToSave.forEach((qid) => dirtyIdsRef.current.delete(qid));
          setSaveState('Saved');
        } else {
          setSaveState('Retrying…');
        }
      } catch {
        setSaveState('Offline');
      } finally {
        saveInFlightRef.current = false;
        if (pendingSaveRef.current && !submittedRef.current) {
          pendingSaveRef.current = false;
          flushAutoSave(false);
        }
      }
    },
    [attempt]
  );

  // Silent 1-second timer for both total time & per-question time (freezes when paused)
  useEffect(() => {
    if (!attempt || attempt.completed_at || paused) return;
    const interval = setInterval(() => {
      setTotalElapsed((prev) => prev + 1);
      setResponses((prev) =>
        prev.map((r, idx) =>
          idx === currentIndexRef.current
            ? { ...r, time_spent_seconds: (r.time_spent_seconds || 0) + 1 }
            : r
        )
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [attempt, paused]);

  // Periodic auto-save every 6 seconds + unload flush
  useEffect(() => {
    if (!attempt || attempt.completed_at) return;
    const autoTimer = setInterval(() => {
      flushAutoSave(false);
    }, 6000);

    const handleBeforeUnload = () => flushAutoSave(true);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      clearInterval(autoTimer);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      flushAutoSave(true);
    };
  }, [attempt, flushAutoSave]);

  const goToQuestion = useCallback(
    (idx) => {
      clearAdvanceTimer();
      if (idx < 0 || idx >= responsesRef.current.length) return;
      flushAutoSave(false);
      setCurrentIndex(idx);
    },
    [clearAdvanceTimer, flushAutoSave]
  );

  const scheduleAutoNext = useCallback(
    (fromIdx) => {
      clearAdvanceTimer();
      if (!autoAdvance) return;
      if (fromIdx < responsesRef.current.length - 1) {
        advanceTimerRef.current = setTimeout(() => {
          flushAutoSave(false);
          setCurrentIndex(fromIdx + 1);
          advanceTimerRef.current = null;
        }, 500);
      }
    },
    [autoAdvance, clearAdvanceTimer, flushAutoSave]
  );

  const handleSubmit = useCallback(
    async (force = false) => {
      if (submitting || !attempt) return;
      clearAdvanceTimer();
      const unanswered = responsesRef.current.filter((r) => r.selected_option === null).length;
      if (
        !force &&
        !window.confirm(
          unanswered > 0
            ? `You have ${unanswered} unanswered question(s). Submit quiz anyway?`
            : 'Submit quiz and generate performance evaluation?'
        )
      ) {
        return;
      }

      submittedRef.current = true;
      setSubmitting(true);
      try {
        const allPayload = responsesRef.current.map((r) => ({
          questionId: r.question_id,
          selectedOption: r.selected_option,
          timeSpentSeconds: r.time_spent_seconds,
          isBookmarked: r.is_bookmarked,
          isMarkedReview: r.is_marked_review,
        }));
        await apiFetch(`/api/attempts/${attempt.id}/submit`, {
          method: 'POST',
          body: JSON.stringify({
            totalTimeSeconds: totalElapsedRef.current,
            responses: allPayload,
          }),
        });
        onAttemptChanged?.();
        navigate(`/attempt/${attempt.id}/review`, { replace: true });
      } catch (err) {
        submittedRef.current = false;
        setError(err.message);
        setSubmitting(false);
      }
    },
    [attempt, clearAdvanceTimer, navigate, onAttemptChanged, submitting]
  );

  // Auto-submit on countdown expiry
  useEffect(() => {
    if (
      attempt?.time_limit_seconds &&
      totalElapsed >= attempt.time_limit_seconds &&
      !submitting
    ) {
      handleSubmit(true);
    }
  }, [attempt, totalElapsed, submitting, handleSubmit]);

  const selectOption = async (optIdx) => {
    const idxAtTap = currentIndex;
    const current = responses[idxAtTap];
    if (!current) return;

    dirtyIdsRef.current.add(current.question_id);

    if (attempt.mode === 'practice') {
      setResponses((prev) =>
        prev.map((r, idx) => (idx === idxAtTap ? { ...r, selected_option: optIdx } : r))
      );
      try {
        const res = await apiFetch(`/api/attempts/${attempt.id}/check-answer`, {
          method: 'POST',
          body: JSON.stringify({
            questionId: current.question_id,
            selectedOption: optIdx,
            timeSpentSeconds: current.time_spent_seconds,
          }),
        });
        setResponses((prev) =>
          prev.map((r, idx) =>
            idx === idxAtTap
              ? {
                  ...r,
                  selected_option: optIdx,
                  is_correct: res.is_correct,
                  question: {
                    ...r.question,
                    correct_options: res.correct_options,
                    explanation: res.explanation,
                    explanation_image: res.explanation_image,
                  },
                }
              : r
          )
        );
        scheduleAutoNext(idxAtTap);
      } catch (err) {
        setError(err.message);
      }
    } else {
      setResponses((prev) =>
        prev.map((r, idx) => (idx === idxAtTap ? { ...r, selected_option: optIdx } : r))
      );
      scheduleAutoNext(idxAtTap);
    }
  };

  const clearSelection = () => {
    clearAdvanceTimer();
    const current = responses[currentIndex];
    if (!current || attempt.mode === 'practice') return;
    dirtyIdsRef.current.add(current.question_id);
    setResponses((prev) =>
      prev.map((r, idx) => (idx === currentIndex ? { ...r, selected_option: null } : r))
    );
    flushAutoSave(false);
  };

  const toggleReviewMark = () => {
    const idxAtTap = currentIndex;
    const current = responses[idxAtTap];
    if (!current) return;
    const nextMarked = !current.is_marked_review;
    dirtyIdsRef.current.add(current.question_id);
    setResponses((prev) =>
      prev.map((r, idx) =>
        idx === idxAtTap ? { ...r, is_marked_review: nextMarked } : r
      )
    );
    if (nextMarked) {
      scheduleAutoNext(idxAtTap);
    }
  };

  const toggleBookmark = () => {
    const current = responses[currentIndex];
    if (!current) return;
    dirtyIdsRef.current.add(current.question_id);
    setResponses((prev) =>
      prev.map((r, idx) =>
        idx === currentIndex ? { ...r, is_bookmarked: !r.is_bookmarked } : r
      )
    );
  };

  const toggleGuess = async () => {
    const current = responses[currentIndex];
    if (!current || !attempt) return;
    const qId = current.question_id;
    setGuessIds((prev) => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
    try {
      const res = await apiFetch(`/api/extras/guesses/${attempt.id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ questionId: qId }),
      });
      setGuessIds(new Set((res.questionIds || []).map(Number)));
    } catch {
      // Revert silently if offline
    }
  };

  const handleToggleFullscreen = () => {
    const next = !distractionFree;
    onToggleDistractionFree?.(next);
    if (next) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const changeFontScale = (delta) => {
    setFontScaleIdx((prev) => {
      const next = Math.max(0, Math.min(FONT_SCALES.length - 1, prev + delta));
      try {
        localStorage.setItem(FONT_SCALE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  actionHandlersRef.current = {
    selectOption,
    goToQuestion,
    toggleReviewMark,
    toggleBookmark,
  };

  // Keyboard shortcuts: 1-6 / A-F to select option, Arrows to navigate, M review, B bookmark
  useEffect(() => {
    if (!attempt || attempt.completed_at) return;
    const handleKeyDown = (e) => {
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || pausedRef.current) return;

      const idx = currentIndexRef.current;
      const list = responsesRef.current;
      const currentItem = list[idx];
      if (!currentItem) return;

      const key = e.key.toLowerCase();
      if (key === 'arrowleft') {
        e.preventDefault();
        actionHandlersRef.current.goToQuestion?.(idx - 1);
      } else if (key === 'arrowright') {
        e.preventDefault();
        actionHandlersRef.current.goToQuestion?.(idx + 1);
      } else if (key === 'm') {
        e.preventDefault();
        actionHandlersRef.current.toggleReviewMark?.();
      } else if (key === 'b') {
        e.preventDefault();
        actionHandlersRef.current.toggleBookmark?.();
      } else {
        const optionCount = currentItem.question?.options?.length || 0;
        let optIdx = -1;
        if (/^[1-6]$/.test(key)) {
          optIdx = Number(key) - 1;
        } else if (['a', 'b', 'c', 'd', 'e', 'f'].includes(key)) {
          optIdx = key.charCodeAt(0) - 97;
        }
        if (optIdx >= 0 && optIdx < optionCount) {
          e.preventDefault();
          actionHandlersRef.current.selectOption?.(optIdx);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [attempt]);

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchEnd = (e) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && currentIndexRef.current < responsesRef.current.length - 1) {
      goToQuestion(currentIndexRef.current + 1);
    } else if (dx > 0 && currentIndexRef.current > 0) {
      goToQuestion(currentIndexRef.current - 1);
    }
  };

  const fontScale = FONT_SCALES[fontScaleIdx] || FONT_SCALES[1];

  if (loading) {
    return <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm">Loading quiz session…</div>;
  }

  if (error || !attempt || responses.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-rose-600">
        {error || 'Unable to load quiz session.'}
      </div>
    );
  }

  const current = responses[currentIndex];
  const q = current.question;
  const remaining = attempt.time_limit_seconds
    ? Math.max(0, attempt.time_limit_seconds - totalElapsed)
    : null;

  const answeredCount = responses.filter((r) => r.selected_option !== null).length;
  const reviewCount = responses.filter((r) => r.is_marked_review).length;
  const unansweredCount = responses.length - answeredCount;

  const showPracticeFeedback =
    attempt.mode === 'practice' &&
    current.selected_option !== null &&
    Array.isArray(q.correct_options);

  const qTimeSec = current.time_spent_seconds || 0;
  const isGuess = guessIds.has(current.question_id);
  const qTimeStyle =
    qTimeSec >= 60
      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
      : qTimeSec >= 45
      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Top Runner Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold uppercase text-indigo-700 dark:bg-indigo-950 dark:text-[#8bbb9b]">
              {attempt.mode} Mode
            </span>
            <h1 className="text-sm font-bold sm:text-base">{attempt.quiz?.title}</h1>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Question {currentIndex + 1} of {responses.length}
            </span>
            <span>·</span>
            <span className="font-mono">
              +{attempt.positive_marks} / -{attempt.negative_marks}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#8bbb9b]">
              <Save className="h-3 w-3" /> {saveState}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              disabled={fontScaleIdx === 0}
              onClick={() => changeFontScale(-1)}
              title="Decrease text size"
              className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              A-
            </button>
            <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
            <button
              type="button"
              disabled={fontScaleIdx === FONT_SCALES.length - 1}
              onClick={() => changeFontScale(1)}
              title="Increase text size"
              className="px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200/70 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAutoAdvance((v) => !v)}
            title="Automatically advance to the next question 500ms after tapping an option or Mark for Review"
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              autoAdvance
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-[#8bbb9b] dark:bg-indigo-950 dark:text-[#8bbb9b]'
                : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            Tap-to-Next: {autoAdvance ? 'ON' : 'OFF'}
          </button>

          <div
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-sm font-semibold ${
              paused
                ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                : remaining !== null && remaining <= 60
                ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{remaining !== null ? formatClock(remaining) : formatClock(totalElapsed)}</span>
          </div>

          {attempt.mode === 'practice' && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              title={paused ? 'Resume practice timer' : 'Pause practice timer'}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                paused
                  ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={distractionFree ? 'Exit focus mode' : 'Distraction-free full screen'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {distractionFree ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => handleSubmit(false)}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-[#8bbb9b] dark:text-[#171d19] dark:hover:bg-[#a8cdb2]"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Submitting…' : 'Submit Test'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        {/* Question Area */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {q.subject}
              </span>
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {q.topic}
              </span>
              {q.exam_tag && (
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 dark:bg-indigo-950 dark:text-[#8bbb9b]">
                  {q.exam_tag}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                title="Time spent on this question (amber >45s, red >60s)"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${qTimeStyle}`}
              >
                <Clock className="h-3 w-3" /> {qTimeSec}s
                {qTimeSec >= 60 ? ' · Slow' : ''}
              </span>

              <button
                type="button"
                onClick={toggleGuess}
                title="Tag as 50/50 Guess to separate real knowledge from lucky guesses"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  isGuess
                    ? 'border-purple-500 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                {isGuess ? '50/50 Guess' : 'Guess?'}
              </button>

              <button
                type="button"
                onClick={toggleBookmark}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  current.is_bookmarked
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-[#8bbb9b] dark:bg-indigo-950 dark:text-[#8bbb9b]'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                {current.is_bookmarked ? 'Bookmarked' : 'Bookmark'}
              </button>

              <button
                type="button"
                onClick={toggleReviewMark}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  current.is_marked_review
                    ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                {current.is_marked_review ? 'Marked Review' : 'Mark Review'}
              </button>

              <button
                type="button"
                onClick={() => setReportingQ(q)}
                title="Report typo or wrong answer key"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className={`mb-6 whitespace-pre-wrap font-medium text-slate-900 dark:text-slate-100 ${fontScale.qClass}`}>
            {q.question_text}
          </div>

          {q.question_image && (
            <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700">
              <img
                src={q.question_image}
                alt="Question diagram"
                className="mx-auto max-h-80 object-contain"
              />
            </div>
          )}

          {/* Options */}
          <div className="space-y-3">
            {q.options.map((optText, idx) => {
              const isSelected = current.selected_option === idx;
              const isCorrectChoice =
                showPracticeFeedback && q.correct_options?.includes(idx);
              const isWrongSelected =
                showPracticeFeedback && isSelected && !isCorrectChoice;

              let cardClasses =
                'border-slate-200 hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60';
              if (showPracticeFeedback) {
                if (isCorrectChoice) {
                  cardClasses =
                    'border-emerald-600 bg-emerald-50/80 dark:border-[#8bbb9b] dark:bg-indigo-950/50';
                } else if (isWrongSelected) {
                  cardClasses =
                    'border-rose-500 bg-rose-50/80 dark:border-rose-600 dark:bg-rose-950/40';
                }
              } else if (isSelected) {
                cardClasses =
                  'border-indigo-600 bg-indigo-50/80 ring-1 ring-indigo-600 dark:border-[#8bbb9b] dark:bg-indigo-950/60 dark:ring-[#8bbb9b]';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => selectOption(idx)}
                  className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-all ${cardClasses}`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      isSelected
                        ? 'bg-indigo-600 text-white dark:bg-[#8bbb9b] dark:text-[#171d19]'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {OPTION_LETTERS[idx] || idx + 1}
                  </span>
                  <span className={`flex-1 whitespace-pre-wrap pt-0.5 ${fontScale.optClass}`}>
                    {optText}
                  </span>
                  {showPracticeFeedback && isCorrectChoice && (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-[#8bbb9b]" />
                  )}
                  {showPracticeFeedback && isWrongSelected && (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Practice Mode Immediate Explanation */}
          {showPracticeFeedback && (
            <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-slate-700 dark:bg-indigo-950/40">
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-[#8bbb9b]">
                Explanation
              </div>
              <div className={`whitespace-pre-wrap text-slate-800 dark:text-slate-200 ${fontScale.expClass}`}>
                {q.explanation || 'No explanation provided.'}
              </div>
              {q.explanation_image && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700">
                  <img
                    src={q.explanation_image}
                    alt="Solution diagram"
                    className="mx-auto max-h-72 object-contain"
                  />
                </div>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => goToQuestion(currentIndex - 1)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              {attempt.mode === 'exam' && current.selected_option !== null && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Clear
                </button>
              )}
            </div>

            {currentIndex < responses.length - 1 ? (
              <button
                type="button"
                onClick={() => goToQuestion(currentIndex + 1)}
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#8bbb9b] dark:text-[#171d19]"
              >
                Save & Next <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSubmit(false)}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-[#8bbb9b] dark:text-[#171d19]"
              >
                <Send className="h-3.5 w-3.5" /> Finish & Submit
              </button>
            )}
          </div>
        </div>

        {/* Question Navigation Palette */}
        <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
          <h2 className="text-sm font-bold">Question Palette</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
            <div className="rounded-lg bg-indigo-50 px-2 py-1.5 text-indigo-700 dark:bg-indigo-950 dark:text-[#8bbb9b]">
              <div className="font-mono text-sm font-bold">{answeredCount}</div>
              <div>Answered</div>
            </div>
            <div className="rounded-lg bg-amber-50 px-2 py-1.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
              <div className="font-mono text-sm font-bold">{reviewCount}</div>
              <div>Review</div>
            </div>
            <div className="rounded-lg bg-slate-100 px-2 py-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <div className="font-mono text-sm font-bold">{unansweredCount}</div>
              <div>Unanswered</div>
            </div>
          </div>

          <div className="mt-4 grid max-h-80 grid-cols-5 gap-2 overflow-y-auto pr-1">
            {responses.map((r, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = r.selected_option !== null;
              const isReview = r.is_marked_review;

              let btnClass =
                'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
              if (isAnswered && isReview) {
                btnClass = 'border-teal-700 bg-teal-700 text-white';
              } else if (isReview) {
                btnClass = 'border-amber-600 bg-amber-600 text-white';
              } else if (isAnswered) {
                btnClass =
                  'border-indigo-600 bg-indigo-600 text-white dark:border-[#8bbb9b] dark:bg-[#8bbb9b] dark:text-[#171d19]';
              }

              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-9 rounded-lg border font-mono text-xs font-bold transition-transform ${btnClass} ${
                    isCurrent
                      ? 'ring-2 ring-indigo-600 ring-offset-2 dark:ring-[#8bbb9b] dark:ring-offset-slate-900'
                      : ''
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-xs bg-indigo-600 dark:bg-[#8bbb9b]" /> Answered
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-xs bg-amber-600" /> Marked for Review
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-xs bg-teal-700" /> Answered & Marked
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-xs border border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-slate-800" />{' '}
              Unanswered
            </div>
            <div className="mt-3 hidden items-start gap-1.5 rounded-lg bg-slate-50 p-2 text-[10px] text-slate-500 dark:bg-slate-800/70 dark:text-slate-400 lg:flex">
              <Keyboard className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Shortcuts: <strong>1–4 / A–D</strong> pick · <strong>← / →</strong> move · <strong>M</strong> review · <strong>B</strong> bookmark
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* Practice Mode Paused Overlay */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <Pause className="mx-auto mb-3 h-10 w-10 text-amber-600" />
            <h2 className="text-lg font-bold">Practice Timer Paused</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Take a short break—your time-per-question stats are frozen until you resume.
            </p>
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Play className="h-4 w-4" /> Resume Practice
            </button>
          </div>
        </div>
      )}

      {reportingQ && (
        <ReportErrorModal question={reportingQ} onClose={() => setReportingQ(null)} />
      )}
    </div>
  );
}
