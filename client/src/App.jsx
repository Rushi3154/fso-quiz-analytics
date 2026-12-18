import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { apiFetch } from './lib/api';
import Navbar from './components/Navbar';
import AuthPage from './pages/AuthPage';
import QuizLibraryPage from './pages/QuizLibraryPage';

// Code-split secondary routes for faster mobile initial load
const QuizSetupPage = lazy(() => import('./pages/QuizSetupPage'));
const QuizRunnerPage = lazy(() => import('./pages/QuizRunnerPage'));
const AttemptReviewPage = lazy(() => import('./pages/AttemptReviewPage'));
const AttemptsHistoryPage = lazy(() => import('./pages/AttemptsHistoryPage'));
const MistakeBankPage = lazy(() => import('./pages/MistakeBankPage'));
const AnalyticsDashboardPage = lazy(() => import('./pages/AnalyticsDashboardPage'));
const FsoTrackerPage = lazy(() => import('./pages/FsoTrackerPage'));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage'));
const SearchBankPage = lazy(() => import('./pages/SearchBankPage'));

function PageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
      Loading…
    </div>
  );
}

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
  const [distractionFree, setDistractionFree] = useState(false);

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
      {!distractionFree && (
        <Navbar activeAttempt={activeAttempt} onRefreshActive={refreshActive} />
      )}
      <Suspense fallback={<PageLoader />}>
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
                <QuizRunnerPage
                  onAttemptChanged={refreshActive}
                  distractionFree={distractionFree}
                  onToggleDistractionFree={setDistractionFree}
                />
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
            path="/search"
            element={
              <ProtectedRoute>
                <SearchBankPage />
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
      </Suspense>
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
