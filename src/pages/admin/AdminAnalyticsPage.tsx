import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BellRing,
  Download,
  Eye,
  History,
  Mail,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { fetchAdminAnalyticsFromDb } from '../../services/supabaseDataService';
import { AdminAnalyticsSummary, AuditLogEntry, ReminderDispatchResult } from '../../types';
import { formatDateTime } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const AdminAnalyticsPage: React.FC = () => {
  const { state, backendStatus, triggerReminderJob, addToast } = useApp();
  const [tab, setTab] = useState<'analytics' | 'audit'>('analytics');

  // Database-driven analytics RPC state (when Supabase is connected)
  const [dbAnalytics, setDbAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Reminder job state
  const [runningReminder, setRunningReminder] = useState(false);
  const [lastReminderResult, setLastReminderResult] = useState<ReminderDispatchResult | null>(null);

  // Audit log filters
  const [auditSearch, setAuditSearch] = useState('');
  const [auditEntityFilter, setAuditEntityFilter] = useState<'ALL' | AuditLogEntry['entityType']>(
    'ALL'
  );

  const loadDbAnalytics = useCallback(async () => {
    if (!backendStatus.supabaseConfigured) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const summary = await fetchAdminAnalyticsFromDb();
      setDbAnalytics(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to query get_admin_analytics RPC.';
      logger.warn('AdminAnalyticsPage', msg);
      setAnalyticsError(msg);
    } finally {
      setAnalyticsLoading(false);
    }
  }, [backendStatus.supabaseConfigured]);

  useEffect(() => {
    loadDbAnalytics();
  }, [loadDbAnalytics]);

  const localFallbackStats = useMemo<AdminAnalyticsSummary>(() => {
    const published = state.circulars.filter((c) => c.status === 'Published');
    const totalViews = state.circulars.reduce((sum, c) => sum + c.viewCount, 0);
    const totalReadEvents = state.readCircularIds.length;

    const deptCounts = new Map<string, number>();
    state.circulars.forEach((c) => {
      deptCounts.set(c.department, (deptCounts.get(c.department) || 0) + 1);
    });

    const categoryCounts = new Map<string, { count: number; views: number }>();
    state.circulars.forEach((c) => {
      const cur = categoryCounts.get(c.category) || { count: 0, views: 0 };
      categoryCounts.set(c.category, {
        count: cur.count + 1,
        views: cur.views + c.viewCount,
      });
    });

    const monthlyCounts = new Map<string, number>();
    published.forEach((c) => {
      const ym = (c.publicationDate || c.createdAt).slice(0, 7);
      monthlyCounts.set(ym, (monthlyCounts.get(ym) || 0) + 1);
    });

    const approvedEvents = published.reduce(
      (sum, c) =>
        sum +
        getLatestVersion(c).extractedDeadlines.filter((d) => d.approvalStatus === 'Approved')
          .length,
      0
    );
    const circularLinkedTasks = state.tasks.filter((t) => Boolean(t.linkedCircularId));
    const completedCircularTasks = circularLinkedTasks.filter((t) => t.completed).length;

    return {
      totalCirculars: state.circulars.length,
      publishedCirculars: published.length,
      pendingReview: state.circulars.filter((c) => c.status === 'Pending Review').length,
      draftCirculars: state.circulars.filter((c) => c.status === 'Draft').length,
      totalViews,
      totalStudents: 1,
      uniqueStudentReaders: totalReadEvents > 0 ? 1 : 0,
      totalReadEvents,
      engagementRatePercent:
        published.length > 0 ? Math.round((totalReadEvents / published.length) * 1000) / 10 : 0,
      approvedEvents,
      totalLinkedTasks: circularLinkedTasks.length,
      completedLinkedTasks: completedCircularTasks,
      openFeedback: state.feedback.filter((f) => f.status === 'Open').length,
      resolvedFeedback: state.feedback.filter((f) => f.status === 'Resolved').length,
      pendingConflicts: state.conflicts.filter((cf) => cf.reviewStatus === 'Pending Review').length,
      departmentBreakdown: Array.from(deptCounts.entries())
        .map(([department, count]) => ({ department, count }))
        .sort((a, b) => b.count - a.count),
      categoryBreakdown: Array.from(categoryCounts.entries())
        .map(([category, val]) => ({ category, count: val.count, views: val.views }))
        .sort((a, b) => b.views - a.views),
      monthlyPublished: Array.from(monthlyCounts.entries())
        .map(([month, count]) => ({ month, count }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      topCirculars: [...state.circulars]
        .sort((a, b) => b.viewCount - a.viewCount)
        .slice(0, 5)
        .map((c) => ({
          id: c.id,
          title: c.title,
          referenceNumber: c.referenceNumber,
          viewCount: c.viewCount,
          readCount: state.readCircularIds.includes(c.id) ? 1 : 0,
        })),
      computedAt: new Date().toISOString(),
    };
  }, [state.circulars, state.conflicts, state.feedback, state.readCircularIds, state.tasks]);

  const stats = dbAnalytics || localFallbackStats;
  const maxDept = Math.max(1, ...stats.departmentBreakdown.map((d) => d.count));
  const maxViews = Math.max(1, ...stats.topCirculars.map((c) => c.viewCount));

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return state.auditLogs.filter((log) => {
      if (auditEntityFilter !== 'ALL' && log.entityType !== auditEntityFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.entityId.toLowerCase().includes(q) ||
        log.userName.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditEntityFilter, auditSearch, state.auditLogs]);

  const handleExportAuditCsv = () => {
    const headers = ['Timestamp', 'Action', 'Entity Type', 'Entity ID', 'Actor', 'Details'];
    const rows = filteredAuditLogs.map((l) => [
      escapeCsvCell(l.createdAt),
      escapeCsvCell(l.action),
      escapeCsvCell(l.entityType),
      escapeCsvCell(l.entityId),
      escapeCsvCell(l.userName),
      escapeCsvCell(l.details),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `circulardiff-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunReminderCheck = async () => {
    setRunningReminder(true);
    try {
      const res = await triggerReminderJob();
      setLastReminderResult(res);
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Reminder job could not run',
        message: err instanceof Error ? err.message : 'Edge Function unavailable.',
      });
    } finally {
      setRunningReminder(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Admin Analytics &amp; Audit Logs
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {backendStatus.supabaseConfigured
              ? 'Aggregated across all database circulars, student reads, linked tasks, and audit events.'
              : 'Local preview mode metrics computed from browser state.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {backendStatus.supabaseConfigured && tab === 'analytics' && (
            <button
              type="button"
              onClick={loadDbAnalytics}
              disabled={analyticsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Metrics</span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'analytics'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'audit'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Audit Logs ({state.auditLogs.length})</span>
            </button>
          </div>
        </div>
      </div>

      {analyticsError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Database Analytics RPC Warning: </span>
            <span>{analyticsError} Showing local session fallback counts.</span>
          </div>
        </div>
      )}

      {tab === 'analytics' ? (
        <div className="space-y-6">
          {/* Top KPI row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Circular Views</div>
              <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                {stats.totalViews}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {stats.publishedCirculars} of {stats.totalCirculars} circulars published
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Student Read Coverage</div>
              <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                {stats.engagementRatePercent}%
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {stats.uniqueStudentReaders} / {stats.totalStudents} student reader(s) ·{' '}
                {stats.totalReadEvents} reads
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Approved Calendar Events</div>
              <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                {stats.approvedEvents}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {stats.pendingConflicts} conflict(s) pending review
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Deadline Task Engagement</div>
              <p className="text-2xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                {stats.completedLinkedTasks} / {stats.totalLinkedTasks}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {stats.openFeedback} open · {stats.resolvedFeedback} resolved feedback
              </p>
            </div>
          </div>

          {/* Real-time, Email & Scheduled Reminder Operations Panel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Notification Channels &amp; Scheduled Deadline Reminders
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live status of Realtime delivery, optional Resend email integration, and the{' '}
                  <code className="font-mono">send-deadline-reminders</code> job.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunReminderCheck}
                disabled={runningReminder || !backendStatus.supabaseConfigured}
                title={
                  backendStatus.supabaseConfigured
                    ? 'Dispatch upcoming deadline reminders now'
                    : 'Configure Supabase and deploy send-deadline-reminders first'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>
                  {runningReminder ? 'Running Reminder Check...' : 'Run Deadline Reminder Check'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                  <Radio className="w-3.5 h-3.5 text-blue-600" />
                  <span>Supabase Realtime</span>
                </div>
                <div className="text-slate-600">
                  {backendStatus.supabaseConfigured
                    ? 'Connected (notifications, feedback, circulars)'
                    : 'Inactive in local preview mode'}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                  <Mail className="w-3.5 h-3.5 text-slate-600" />
                  <span>Email Provider (Resend)</span>
                </div>
                <div className="text-slate-600">
                  {backendStatus.resendConfigured
                    ? 'RESEND_API_KEY configured on server'
                    : 'Not configured (in-app reminders only)'}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                  <BellRing className="w-3.5 h-3.5 text-slate-600" />
                  <span>Scheduled Reminder Job</span>
                </div>
                <div className="text-slate-600">
                  {lastReminderResult
                    ? `Last run (${lastReminderResult.reminderDate}): ${lastReminderResult.inAppCreated} in-app, ${lastReminderResult.emailsSent} email(s)`
                    : backendStatus.supabaseConfigured
                    ? 'Ready for pg_cron or manual admin trigger'
                    : 'Requires Supabase Edge Function deployment'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Most Viewed Circulars */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">Most Viewed Circulars</h3>
              <div className="space-y-3 text-xs">
                {stats.topCirculars.map((c) => (
                  <div key={c.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 truncate">{c.title}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600 tabular-nums shrink-0">
                        <Eye className="w-3 h-3 text-slate-400" />
                        {c.viewCount} ({c.readCount} reads)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.round((c.viewCount / maxViews) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Department-wise Distribution */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Department-wise Circular Distribution
              </h3>
              <div className="space-y-3 text-xs">
                {stats.departmentBreakdown.map((item) => (
                  <div key={item.department} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-800">{item.department}</span>
                      <span className="font-mono text-slate-600 tabular-nums">{item.count}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-900 rounded-full"
                        style={{ width: `${Math.round((item.count / maxDept) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Most Frequently Accessed Categories */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Category Access &amp; Distribution
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] text-slate-500">
                      <th className="py-2.5 px-5">Category</th>
                      <th className="py-2.5 px-4 text-right">Circulars</th>
                      <th className="py-2.5 px-5 text-right">Total Views</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.categoryBreakdown.map((row) => (
                      <tr key={row.category}>
                        <td className="py-3 px-5 font-medium text-slate-900">{row.category}</td>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                          {row.count}
                        </td>
                        <td className="py-3 px-5 text-right tabular-nums text-slate-800 font-medium">
                          {row.views}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Circulars Published Over Time */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Circulars Published Over Time
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] text-slate-500">
                      <th className="py-2.5 px-5">Month</th>
                      <th className="py-2.5 px-5 text-right">Published Count</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stats.monthlyPublished.map((row) => (
                      <tr key={row.month}>
                        <td className="py-3 px-5 font-mono text-slate-800">{row.month}</td>
                        <td className="py-3 px-5 text-right tabular-nums font-semibold text-slate-900">
                          {row.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search audit action, entity ID, actor, or details..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              <select
                value={auditEntityFilter}
                onChange={(e) =>
                  setAuditEntityFilter(e.target.value as 'ALL' | AuditLogEntry['entityType'])
                }
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Entities</option>
                <option value="circular">Circular</option>
                <option value="version">Version</option>
                <option value="conflict">Conflict</option>
                <option value="feedback">Feedback</option>
                <option value="event">Event / Reminder</option>
                <option value="auth">Auth</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportAuditCsv}
              disabled={filteredAuditLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Audit CSV</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                    <th className="py-3 px-5">Action</th>
                    <th className="py-3 px-4">Entity</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-semibold text-slate-900">{log.action}</td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {log.entityType}:{log.entityId}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.userName}</td>
                      <td className="py-3 px-4 text-slate-600">{log.details}</td>
                      <td className="py-3 px-5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
