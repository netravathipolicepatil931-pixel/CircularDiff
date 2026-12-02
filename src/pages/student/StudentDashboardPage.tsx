import React, { useMemo } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  GitCompare,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import { DashboardWelcome } from '../../components/common/DashboardWelcome';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import {
  buildCalendarEvents,
  filterRelevantCircularsForStudent,
} from '../../services/circularService';
import { daysUntil, formatDate } from '../../utils/dateUtils';

export const StudentDashboardPage: React.FC = () => {
  const { state, currentUser, navigate, toggleTaskCompletion } = useApp();

  const relevantCirculars = useMemo(
    () =>
      filterRelevantCircularsForStudent(
        state.circulars,
        currentUser,
        state.departments,
        state.programmes
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [currentUser, state.circulars, state.departments, state.programmes]
  );

  const urgentAnnouncements = useMemo(
    () => relevantCirculars.filter((c) => c.priority === 'Urgent' || c.priority === 'High'),
    [relevantCirculars]
  );

  const myTasks = useMemo(
    () =>
      state.tasks.filter((t) => !currentUser || t.studentId === currentUser.id),
    [currentUser, state.tasks]
  );

  const upcomingDeadlines = useMemo(
    () =>
      buildCalendarEvents(relevantCirculars, myTasks)
        .filter((ev) => !ev.completed && daysUntil(ev.date) >= 0)
        .slice(0, 5),
    [myTasks, relevantCirculars]
  );

  const pendingTasks = useMemo(
    () =>
      myTasks
        .filter((t) => !t.completed)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 4),
    [myTasks]
  );

  const unreadNotifications = useMemo(
    () => state.notifications.filter((n) => !n.isRead),
    [state.notifications]
  );

  const savedCirculars = useMemo(
    () =>
      state.bookmarks
        .map((bm) =>
          state.circulars.find((c) => c.id === bm.circularId && c.status === 'Published')
        )
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [state.bookmarks, state.circulars]
  );

  const unreadCircularCount = useMemo(
    () => relevantCirculars.filter((c) => !state.readCircularIds.includes(c.id)).length,
    [relevantCirculars, state.readCircularIds]
  );

  const pendingTaskCount = useMemo(
    () => myTasks.filter((t) => !t.completed).length,
    [myTasks]
  );

  const studentMeta = [
    currentUser?.programme || currentUser?.department,
    currentUser?.semester,
    currentUser?.academicYear,
    currentUser?.preferredLanguage ? `Preferred language: ${currentUser.preferredLanguage}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const studentSummary =
    unreadCircularCount > 0 || pendingTaskCount > 0
      ? `You have ${unreadCircularCount} unread ${unreadCircularCount === 1 ? 'circular' : 'circulars'} and ${pendingTaskCount} pending ${pendingTaskCount === 1 ? 'task' : 'tasks'} to stay on top of.`
      : 'You are all caught up on your circulars and tasks.';

  return (
    <div className="space-y-6">
      {/* Welcome & AI Shortcut */}
      <DashboardWelcome
        badgeIcon={<GraduationCap className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
        badgeText="Student Dashboard"
        title={`Welcome back, ${currentUser?.name.split(' ')[0] || 'Student'}`}
        subtitle={studentMeta || 'Track university circulars, deadlines, and version updates in one place.'}
        summary={studentSummary}
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate('/student/compare')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare Versions</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/student/assistant')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ask AI Assistant</span>
            </button>
          </>
        }
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/student/feed')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Relevant Circulars</div>
          <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {relevantCirculars.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {unreadCircularCount} unread updates
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/student/tasks')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Pending Tasks</div>
          <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {pendingTaskCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {upcomingDeadlines.length} upcoming deadlines
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/student/notifications')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Unread Notifications</div>
          <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {unreadNotifications.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Circular &amp; reminder alerts</p>
        </button>

        <button
          type="button"
          onClick={() => navigate('/student/notifications?tab=bookmarks')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-4 transition-colors"
        >
          <div className="text-xs text-slate-500">Saved Circulars</div>
          <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
            {savedCirculars.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Bookmarked for quick access</p>
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left 2 Columns: Latest Circulars & Urgent Announcements */}
        <div className="lg:col-span-2 space-y-6">
          {urgentAnnouncements.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Important Announcements</h3>
                <button
                  type="button"
                  onClick={() => navigate('/student/feed')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {urgentAnnouncements.slice(0, 3).map((cir) => {
                  const latest = getLatestVersion(cir);
                  return (
                    <div
                      key={cir.id}
                      onClick={() => navigate(`/student/circulars/${cir.id}`)}
                      className="p-4 hover:bg-slate-50 cursor-pointer flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono text-slate-700">{cir.referenceNumber}</span>
                          <span>·</span>
                          <span>{latest.versionLabel}</span>
                          <span>·</span>
                          <span className="tabular-nums">{formatDate(cir.publicationDate)}</span>
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{cir.title}</div>
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {latest.studentExplanation}
                        </p>
                      </div>
                      <StatusBadge status={cir.priority} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Latest Circulars */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Latest Circulars for You</h3>
              <button
                type="button"
                onClick={() => navigate('/student/feed')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                <span>Open feed</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {relevantCirculars.slice(0, 4).map((cir) => {
                const latest = getLatestVersion(cir);
                const isUnread = !state.readCircularIds.includes(cir.id);
                return (
                  <div
                    key={cir.id}
                    onClick={() => navigate(`/student/circulars/${cir.id}`)}
                    className="p-4 hover:bg-slate-50 cursor-pointer space-y-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500">
                        <span className="font-mono text-slate-700">{cir.referenceNumber}</span>
                        <span>·</span>
                        <span>{cir.category}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatDate(cir.publicationDate)}</span>
                        {isUnread && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-blue-700">Unread</span>
                          </>
                        )}
                      </div>
                      {cir.versions.length > 1 && (
                        <span className="text-[11px] font-medium text-amber-700">
                          Revised ({latest.versionLabel})
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{cir.title}</div>
                    <p className="text-slate-600 line-clamp-2">{latest.shortSummary || latest.studentExplanation}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Deadlines, Pending Tasks, Saved & Notifications */}
        <div className="space-y-6">
          {/* Upcoming Deadlines */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CalendarDays className="w-4 h-4 text-blue-600" />
                <span>Upcoming Deadlines</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/student/tasks')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                Calendar
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {upcomingDeadlines.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No upcoming deadlines.</div>
              ) : (
                upcomingDeadlines.map((ev) => {
                  const dLeft = daysUntil(ev.date);
                  return (
                    <div
                      key={ev.id}
                      onClick={() => navigate('/student/tasks')}
                      className="px-4 py-3 hover:bg-slate-50 cursor-pointer text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[11px] tabular-nums">
                        <span className={dLeft <= 3 ? 'font-semibold text-rose-600' : 'font-medium text-blue-700'}>
                          {formatDate(ev.date)}
                        </span>
                        <span className="text-slate-400">
                          {dLeft === 0 ? 'Today' : `in ${dLeft}d`}
                        </span>
                      </div>
                      <div className="font-medium text-slate-900">{ev.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {ev.category}
                        {ev.circularRef ? ` · ${ev.circularRef}` : ''}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Pending Tasks */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CheckSquare className="w-4 h-4 text-slate-500" />
                <span>Pending Tasks</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/student/tasks')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                Manage
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {pendingTasks.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">All tasks completed.</div>
              ) : (
                pendingTasks.map((t) => (
                  <div key={t.id} className="px-4 py-3 flex items-start gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => toggleTaskCompletion(t.id)}
                      className="mt-0.5 text-slate-400 hover:text-emerald-600 shrink-0"
                      aria-label={`Complete ${t.title}`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">{t.title}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Due {formatDate(t.dueDate)} · {t.priority}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Saved Circulars & Notifications */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <Bookmark className="w-3.5 h-3.5 text-blue-600" />
                Saved Circulars ({savedCirculars.length})
              </span>
              <button
                type="button"
                onClick={() => navigate('/student/notifications?tab=bookmarks')}
                className="text-blue-700 font-medium"
              >
                All saved
              </button>
            </div>
            {savedCirculars.slice(0, 2).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/student/circulars/${c.id}`)}
                className="block w-full text-left p-2.5 bg-slate-50 hover:bg-slate-100 rounded-lg"
              >
                <div className="font-medium text-slate-900 truncate">{c.title}</div>
                <div className="text-[11px] font-mono text-slate-500">{c.referenceNumber}</div>
              </button>
            ))}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <Bell className="w-3.5 h-3.5 text-slate-500" />
                Unread Alerts ({unreadNotifications.length})
              </span>
              <button
                type="button"
                onClick={() => navigate('/student/notifications')}
                className="text-blue-700 font-medium"
              >
                Open inbox
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
