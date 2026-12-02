import React from 'react';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import { AppProvider, useApp } from './context/AppContext';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { UnauthorizedPage } from './pages/UnauthorizedPage';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { ConflictReviewPage } from './pages/admin/ConflictReviewPage';
import { FeedbackInboxPage } from './pages/admin/FeedbackInboxPage';
import { ManageCircularsPage } from './pages/admin/ManageCircularsPage';
import { ProcessingQueuePage } from './pages/admin/ProcessingQueuePage';
import { ReviewPublishPage } from './pages/admin/ReviewPublishPage';
import { UploadCircularPage } from './pages/admin/UploadCircularPage';
import { VersionHistoryPage } from './pages/shared/VersionHistoryPage';
import { AiAssistantPage } from './pages/student/AiAssistantPage';
import { CircularDetailsPage } from './pages/student/CircularDetailsPage';
import { CircularFeedPage } from './pages/student/CircularFeedPage';
import { NotificationsBookmarksPage } from './pages/student/NotificationsBookmarksPage';
import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { StudentProfilePage } from './pages/student/StudentProfilePage';
import { TasksDeadlinesPage } from './pages/student/TasksDeadlinesPage';
import { UserRole } from './types';

const RouteView: React.FC = () => {
  const {
    currentUser,
    authLoading,
    dataLoading,
    dbError,
    route,
    retrySupabaseSync,
    logout,
  } = useApp();
  const { path } = route;

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-600 gap-3 px-4">
        <Loader2 className="w-6 h-6 animate-spin text-slate-900" />
        <div className="text-xs font-medium text-slate-700">
          Restoring session and loading workspace...
        </div>
      </div>
    );
  }

  if (path === '/reset-password') {
    return <ResetPasswordPage />;
  }

  if (path === '/forgot-password') {
    return <ForgotPasswordPage />;
  }

  if (!currentUser || path === '/login') {
    return <LoginPage />;
  }

  if (dbError) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="bg-white border border-rose-200 rounded-xl p-6 space-y-4 text-xs">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Database Connection Error
              </h2>
              <p className="text-slate-600 leading-relaxed">{dbError}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => retrySupabaseSync()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const loadingBanner = dataLoading ? (
    <div className="mb-4 px-3.5 py-2 bg-white border border-slate-200 rounded-lg flex items-center gap-2 text-xs text-slate-600">
      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
      <span>Syncing latest circulars and profile data from Supabase...</span>
    </div>
  ) : null;

  // Protected Role Routes
  if (path.startsWith('/admin/')) {
    if (currentUser.role !== UserRole.ADMIN) {
      return <UnauthorizedPage requiredRole={UserRole.ADMIN} />;
    }
    return (
      <>
        {loadingBanner}
        {path === '/admin/upload' ? (
          <UploadCircularPage />
        ) : path === '/admin/processing' ? (
          <ProcessingQueuePage />
        ) : path === '/admin/review' ? (
          <ReviewPublishPage />
        ) : path === '/admin/circulars' ? (
          <ManageCircularsPage />
        ) : path === '/admin/compare' ? (
          <VersionHistoryPage />
        ) : path === '/admin/conflicts' ? (
          <ConflictReviewPage />
        ) : path === '/admin/analytics' ? (
          <AdminAnalyticsPage />
        ) : path === '/admin/feedback' ? (
          <FeedbackInboxPage />
        ) : (
          <AdminDashboardPage />
        )}
      </>
    );
  }

  if (path.startsWith('/student/')) {
    if (currentUser.role !== UserRole.STUDENT) {
      return <UnauthorizedPage requiredRole={UserRole.STUDENT} />;
    }
    if (path.startsWith('/student/circulars/')) {
      const id = path.slice('/student/circulars/'.length);
      if (id) {
        return (
          <>
            {loadingBanner}
            <CircularDetailsPage circularId={id} />
          </>
        );
      }
    }
    return (
      <>
        {loadingBanner}
        {path === '/student/feed' ? (
          <CircularFeedPage />
        ) : path === '/student/compare' ? (
          <VersionHistoryPage />
        ) : path === '/student/assistant' ? (
          <AiAssistantPage />
        ) : path === '/student/tasks' ? (
          <TasksDeadlinesPage />
        ) : path === '/student/notifications' ? (
          <NotificationsBookmarksPage />
        ) : path === '/student/profile' ? (
          <StudentProfilePage />
        ) : (
          <StudentDashboardPage />
        )}
      </>
    );
  }

  return currentUser.role === UserRole.ADMIN ? <AdminDashboardPage /> : <StudentDashboardPage />;
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell>
          <RouteView />
        </AppShell>
      </AppProvider>
    </ErrorBoundary>
  );
}
