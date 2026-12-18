import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { apiFetch } from './lib/api';
import Navbar from './components/Navbar';
import AuthPage from './pages/AuthPage';
import QuizLibraryPage from './pages/QuizLibraryPage';
import QuizSetupPage from './pages/QuizSetupPage';
import QuizRunnerPage from './pages/QuizRunnerPage';
import AttemptReviewPage from './pages/AttemptReviewPage';
import AttemptsHistoryPage from './pages/AttemptsHistoryPage';
import MistakeBankPage from './pages/MistakeBankPage';
import AnalyticsDashboardPage from './pages/AnalyticsDashboardPage';
import FsoTrackerPage from './pages/FsoTrackerPage';
import AdminDashboardPage from './pages/AdminDashboardPage';

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Checking session…
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  if (adminOnly && !user.isAdmin) return <Navigate to="/" replace />;
  return children;
}

function AppShell() {
  const { user } = useAuth();
  const [activeAttempt, setActiveAttempt] = useState(null);

  const refreshActive = useCallback(async () => {
    if (!user) {
      setActiveAttempt(null);
      return;
    }
    try {
      const res = await apiFetch('/api/attempts/active');
      setActiveAttempt(res.active || null);
    } catch {
      setActiveAttempt(null);
    }
  }, [user]);

  useEffect(() => {
    refreshActive();
  }, [refreshActive]);

  return (
    <div className="min-h-screen bg-slate-50 pb-16 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100 md:pb-0">
      <Navbar activeAttempt={activeAttempt} onRefreshActive={refreshActive} />
      <Routes>
        <Route path="/auth" element={user ? <Navigate to="/" replace /> : <AuthPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <QuizLibraryPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quiz/:id/setup"
          element={
            <ProtectedRoute>
              <QuizSetupPage onAttemptStarted={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/attempt/:id"
          element={
            <ProtectedRoute>
              <QuizRunnerPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/attempt/:id/review"
          element={
            <ProtectedRoute>
              <AttemptReviewPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/history"
          element={
            <ProtectedRoute>
              <AttemptsHistoryPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/mistakes"
          element={
            <ProtectedRoute>
              <MistakeBankPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <AnalyticsDashboardPage onAttemptChanged={refreshActive} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/fso-tracker"
          element={
            <ProtectedRoute>
              <FsoTrackerPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute adminOnly>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
