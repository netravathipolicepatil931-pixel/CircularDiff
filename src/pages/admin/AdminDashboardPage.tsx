import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Eye,
  FilePlus2,
  FileText,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { DashboardWelcome } from '../../components/common/DashboardWelcome';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { daysUntil, formatDate } from '../../utils/dateUtils';

export const AdminDashboardPage: React.FC = () => {
  const { state, currentUser, backendStatus, navigate } = useApp();

  const published = state.circulars.filter((c) => c.status === 'Published');
  const pendingReview = state.circulars.filter((c) => c.status === 'Pending Review');
  const openConflicts = state.conflicts.filter((c) => c.reviewStatus === 'Pending Review');
  const openFeedback = state.feedback.filter((f) => f.status === 'Open');

  const totalViews = state.circulars.reduce((sum, c) => sum + c.viewCount, 0);

  const attentionSummary =
    pendingReview.length > 0 || openConflicts.length > 0 || openFeedback.length > 0
      ? `Attention needed: ${pendingReview.length} pending ${pendingReview.length === 1 ? 'approval' : 'approvals'}, ${openConflicts.length} open ${openConflicts.length === 1 ? 'conflict' : 'conflicts'}, and ${openFeedback.length} student ${openFeedback.length === 1 ? 'query' : 'queries'}.`
      : 'All review queues, conflict checks, and student queries are up to date.';

  const upcomingApprovedDeadlines = state.circulars
    .filter((c) => c.status === 'Published')
    .flatMap((c) =>
      getLatestVersion(c)
        .extractedDeadlines.filter((d) => d.approvalStatus === 'Approved' && daysUntil(d.dueDate) >= 0)
        .map((d) => ({ ...d, circularRef: c.referenceNumber, circularTitle: c.title }))
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <DashboardWelcome
        badgeIcon={<Shield className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
        badgeText={`Admin Dashboard · ${currentUser?.department || 'Administration'}`}
        title={`Welcome back, ${currentUser?.name || 'Administrator'}`}
        subtitle="Monitor circular uploads, pending approvals, upcoming academic deadlines, conflicts, and student feedback."
        summary={attentionSummary}
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate('/admin/review')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Review Queue ({pendingReview.length})
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/upload')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Upload Circular</span>
            </button>
          </>
        }
      />

      {(!backendStatus.geminiConfigured || !backendStatus.supabaseConfigured) && (
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Environment status: </span>
          <span>
            {backendStatus.supabaseConfigured
              ? 'Supabase database connected'
              : 'Using local browser demo persistence (configure VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY for cloud DB)'}
            {' · '}
            {backendStatus.geminiConfigured
              ? 'Server Gemini AI active'
              : 'GEMINI_API_KEY not set on server'}
          </span>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Circulars</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
            {state.circulars.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {published.length} published · {totalViews} total views
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Pending Approvals</span>
            <ClipboardCheck className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
            {pendingReview.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Requires human verification</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Potential Conflicts</span>
            <AlertTriangle className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
            {openConflicts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {state.conflicts.length} total detected
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Open Feedback</span>
            <MessageSquare className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
            {openFeedback.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Student clarification requests</p>
        </div>
      </div>

      {/* Main 2-row workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Uploads Table */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Uploads &amp; Engagement</h3>
            <button
              type="button"
              onClick={() => navigate('/admin/circulars')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              <span>All circulars</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">Circular</th>
                  <th className="py-2.5 px-4">Version</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Views</th>
                  <th className="py-2.5 px-5 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {state.circulars.slice(0, 6).map((cir) => (
                  <tr
                    key={cir.id}
                    onClick={() => navigate(`/admin/review?circular=${cir.id}`)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-3 px-5">
                      <div className="font-medium text-slate-900 line-clamp-1">{cir.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {cir.referenceNumber} · {cir.department}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">v{cir.currentVersion}.0</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={cir.status} />
                    </td>
                    <td className="py-3 px-4 text-right text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Eye className="w-3 h-3 text-slate-400" />
                        {cir.viewCount}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDate(cir.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming Academic Deadlines */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900">Upcoming Deadlines</h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/analytics')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Analytics
            </button>
          </div>
          {upcomingApprovedDeadlines.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">No upcoming approved deadlines.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingApprovedDeadlines.map((dl) => (
                <div key={dl.id} className="px-5 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-medium text-blue-700">{formatDate(dl.dueDate)}</span>
                    <span className="text-slate-400">in {daysUntil(dl.dueDate)}d</span>
                  </div>
                  <div className="font-medium text-slate-900">{dl.title}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {dl.circularRef} · {dl.eventType}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom row: Potential Document Conflicts + Recent Student Feedback */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Potential Document Conflicts</h3>
            <button
              type="button"
              onClick={() => navigate('/admin/conflicts')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Review conflicts
            </button>
          </div>
          {state.conflicts.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">No document conflicts detected.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.conflicts.slice(0, 3).map((cf) => (
                <div
                  key={cf.id}
                  onClick={() => navigate('/admin/conflicts')}
                  className="px-5 py-3.5 hover:bg-slate-50 cursor-pointer text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={cf.severity} />
                    <StatusBadge status={cf.reviewStatus} />
                  </div>
                  <p className="text-slate-800 font-medium leading-relaxed">
                    {cf.conflictDescription}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Student Feedback</h3>
            <button
              type="button"
              onClick={() => navigate('/admin/feedback')}
              className="text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              Feedback inbox
            </button>
          </div>
          {state.feedback.length === 0 ? (
            <div className="p-5 text-xs text-slate-500">No student feedback submitted yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {state.feedback.slice(0, 3).map((fb) => {
                const cir = state.circulars.find((c) => c.id === fb.circularId);
                return (
                  <div
                    key={fb.id}
                    onClick={() => navigate('/admin/feedback')}
                    className="px-5 py-3.5 hover:bg-slate-50 cursor-pointer text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{fb.studentName}</span>
                      <StatusBadge status={fb.status} />
                    </div>
                    <p className="text-slate-600 line-clamp-2">{fb.message}</p>
                    <div className="text-[11px] font-mono text-slate-400">
                      {cir?.referenceNumber || fb.circularId}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
