import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  BarChart3,
  AlertTriangle,
  History,
  Sun,
  Moon,
  LogOut,
  ClipboardCheck,
  PlayCircle,
  X,
  Shield,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiFetch, formatClock } from '../lib/api';

export default function Navbar({ activeAttempt, onRefreshActive }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const navItems = [
    { to: '/', label: 'Quizzes', shortLabel: 'Quizzes', icon: BookOpen },
    { to: '/search', label: 'Search', shortLabel: 'Search', icon: Search },
    { to: '/fso-tracker', label: 'FSO Tracker', shortLabel: 'Tracker', icon: ClipboardCheck },
    { to: '/analytics', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3 },
    { to: '/mistakes', label: 'Mistake Bank', shortLabel: 'Mistakes', icon: AlertTriangle },
    { to: '/history', label: 'Attempts', shortLabel: 'History', icon: History },
    ...(user?.isAdmin ? [{ to: '/admin', label: 'Admin', shortLabel: 'Admin', icon: Shield }] : []),
  ];

  const handleDiscardActive = async () => {
    if (!activeAttempt) return;
    await apiFetch(`/api/attempts/${activeAttempt.id}`, { method: 'DELETE' });
    onRefreshActive?.();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  const inQuizRunner = location.pathname.startsWith('/attempt/');
  const activeRemainingSec =
    activeAttempt?.time_limit_seconds > 0
      ? Math.max(0, activeAttempt.time_limit_seconds - (activeAttempt.total_time_seconds || 0))
      : null;

  return (
    <>
    <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-slate-900 dark:text-white">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-indigo-600 text-[11px] font-extrabold tracking-wider text-white dark:bg-[#8bbb9b] dark:text-[#171d19]">
            FSO
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight sm:text-base">
              FSO Prep & Analytics
            </div>
            <div className="hidden text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:block">
              Syllabus Tracker · Mock Engine · Insights
            </div>
          </div>
        </Link>

        {user && (
          <nav className="hidden items-center gap-1 overflow-x-auto md:flex">
            {navItems.map(({ to, label, icon: Icon }) => {
              const active =
                to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
              return (
                <Link
                  key={to}
                  to={to}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-[#8bbb9b]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user && (
            <>
              <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:flex">
                <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-[#8bbb9b]" />
                <span>{user.username}</span>
                {user.isAdmin && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          )}
        </div>
      </div>

      {user && activeAttempt && !inQuizRunner && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs dark:border-amber-900/60 dark:bg-amber-950/40">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <PlayCircle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span>
                In-progress: <strong>{activeAttempt.quiz?.title}</strong>
                {activeAttempt.subject_filter ? (
                  <span className="ml-1 rounded bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-950 dark:bg-amber-900/70 dark:text-amber-100">
                    {activeAttempt.subject_filter}
                  </span>
                ) : null}{' '}
                ({activeAttempt.answered_count}/{activeAttempt.total_questions} answered
                {activeRemainingSec !== null
                  ? ` · ${formatClock(activeRemainingSec)} left`
                  : activeAttempt.total_time_seconds > 0
                  ? ` · ${formatClock(activeAttempt.total_time_seconds)} elapsed`
                  : ''}
                )
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/attempt/${activeAttempt.id}`}
                className="rounded-md bg-amber-700 px-2.5 py-1 font-semibold text-white hover:bg-amber-800"
              >
                Resume Quiz
              </Link>
              <button
                type="button"
                onClick={handleDiscardActive}
                title="Discard active attempt"
                className="rounded-md p-1 text-amber-800 hover:bg-amber-200/60 dark:text-amber-300 dark:hover:bg-amber-900/60"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </header>

    {/* Compact Mobile Bottom Navigation Bar */}
    {user && !inQuizRunner && (
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 md:hidden">
        <div className="flex items-stretch justify-around px-1 py-1">
          {navItems.map(({ to, shortLabel, icon: Icon }) => {
            const active =
              to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition-colors ${
                  active
                    ? 'text-indigo-700 dark:text-[#8bbb9b]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    )}
    </>
  );
}
