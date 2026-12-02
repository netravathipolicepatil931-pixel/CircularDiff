import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileText, MessageSquare, Send } from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApp } from '../../context/AppContext';
import { FeedbackStatus } from '../../types';
import { formatDateTime } from '../../utils/dateUtils';

export const FeedbackInboxPage: React.FC = () => {
  const { state, navigate, respondToFeedback } = useApp();

  const [filterStatus, setFilterStatus] = useState<'ALL' | FeedbackStatus>('ALL');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const filtered = useMemo(
    () =>
      state.feedback.filter(
        (f) => filterStatus === 'ALL' || f.status === filterStatus
      ),
    [filterStatus, state.feedback]
  );

  const openCount = state.feedback.filter((f) => f.status === 'Open').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Student Feedback Inbox
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Review student clarification requests linked to circulars and publish official responses.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-600 tabular-nums">
          {openCount} pending clarification(s)
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['ALL', 'Open', 'Replied', 'Resolved'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilterStatus(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              filterStatus === tab
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab === 'ALL' ? `All (${state.feedback.length})` : tab}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="w-5 h-5" />}
          title="No feedback requests in this view"
          description="Student clarification questions submitted from Circular Details appear here."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((fb) => {
            const cir = state.circulars.find((c) => c.id === fb.circularId);
            const draft = replyDrafts[fb.id] ?? fb.response ?? '';

            return (
              <div
                key={fb.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{fb.studentName}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500">{fb.studentEmail}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 tabular-nums">
                      {formatDateTime(fb.createdAt)}
                    </span>
                  </div>
                  <StatusBadge status={fb.status} />
                </div>

                {cir && (
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/review?circular=${cir.id}`)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono text-blue-700 hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      Related Circular: {cir.referenceNumber} — {cir.title}
                    </span>
                  </button>
                )}

                <p className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 leading-relaxed">
                  {fb.message}
                </p>

                <div className="space-y-2.5">
                  <label className="block font-medium text-slate-700">
                    Administrator Response
                  </label>
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))
                    }
                    placeholder="Write a clear clarification for the student..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={!draft.trim()}
                      onClick={() => respondToFeedback(fb.id, draft, 'Replied')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Reply</span>
                    </button>
                    <button
                      type="button"
                      disabled={!draft.trim()}
                      onClick={() => respondToFeedback(fb.id, draft, 'Resolved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Reply &amp; Mark Resolved</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
