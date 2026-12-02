import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Plus,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DocumentPreview } from '../../components/common/DocumentPreview';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { EventCategory, ExtractedEvent, ImportantDateItem } from '../../types';
import { formatDate } from '../../utils/dateUtils';

export const ReviewPublishPage: React.FC = () => {
  const { state, route, navigate, updateAndPublishCircular } = useApp();

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (route.query.circular) return route.query.circular;
    const pending = state.circulars.find((c) => c.status === 'Pending Review');
    return pending?.id || state.circulars[0]?.id || '';
  });

  useEffect(() => {
    if (route.query.circular) setSelectedId(route.query.circular);
  }, [route.query.circular]);

  const selected = state.circulars.find((c) => c.id === selectedId) || state.circulars[0];
  const latest = selected ? getLatestVersion(selected) : null;

  const [title, setTitle] = useState(selected?.title || '');
  const [referenceNumber, setReferenceNumber] = useState(selected?.referenceNumber || '');
  const [targetAudience, setTargetAudience] = useState(
    latest?.targetAudienceText || selected?.targetAudience || ''
  );
  const [shortSummary, setShortSummary] = useState(latest?.shortSummary || '');
  const [aiSummary, setAiSummary] = useState(latest?.aiSummary || '');
  const [studentExplanation, setStudentExplanation] = useState(latest?.studentExplanation || '');
  const [importantDates, setImportantDates] = useState<ImportantDateItem[]>(
    latest?.importantDates || []
  );
  const [actionsText, setActionsText] = useState((latest?.requiredActions || []).join('\n'));
  const [instructionsText, setInstructionsText] = useState(
    (latest?.importantInstructions || []).join('\n')
  );
  const [deadlines, setDeadlines] = useState<ExtractedEvent[]>(latest?.extractedDeadlines || []);

  const [newImpLabel, setNewImpLabel] = useState('');
  const [newImpDate, setNewImpDate] = useState('2026-12-10');

  const [newDlTitle, setNewDlTitle] = useState('');
  const [newDlDate, setNewDlDate] = useState('2026-12-10');
  const [newDlCat, setNewDlCat] = useState<EventCategory>('Assignment Submission');

  const [savingAction, setSavingAction] = useState<'publish' | 'draft' | 'reject' | null>(null);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (selected && latest) {
      setTitle(selected.title);
      setReferenceNumber(selected.referenceNumber);
      setTargetAudience(latest.targetAudienceText || selected.targetAudience);
      setShortSummary(latest.shortSummary || '');
      setAiSummary(latest.aiSummary || '');
      setStudentExplanation(latest.studentExplanation || '');
      setImportantDates(latest.importantDates || []);
      setActionsText(latest.requiredActions.join('\n'));
      setInstructionsText(latest.importantInstructions.join('\n'));
      setDeadlines(latest.extractedDeadlines);
      setValidationError('');
    }
  }, [selected, latest]);

  if (!selected || !latest) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="w-5 h-5" />}
        title="No circulars to review"
        description="Upload a text-based PDF or DOCX circular first to review extracted summaries and deadlines."
        actionLabel="Upload Circular"
        onAction={() => navigate('/admin/upload')}
      />
    );
  }

  const handleAddImportantDate = () => {
    if (newImpLabel.trim().length < 2 || !newImpDate.trim()) return;
    setImportantDates((prev) => [
      ...prev,
      { label: newImpLabel.trim(), date: newImpDate.trim(), pageReference: 'Page 1' },
    ]);
    setNewImpLabel('');
  };

  const handleRemoveImportantDate = (idx: number) => {
    setImportantDates((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddDeadline = () => {
    if (newDlTitle.trim().length < 2 || !newDlDate) return;
    setDeadlines((prev) => [
      ...prev,
      {
        id: `dl-man-${Date.now()}`,
        circularId: selected.id,
        circularVersionNumber: latest.versionNumber,
        title: newDlTitle.trim(),
        eventType: newDlCat,
        dueDate: newDlDate,
        description: newDlTitle.trim(),
        pageReference: 'Page 1',
        approvalStatus: 'Approved',
      },
    ]);
    setNewDlTitle('');
  };

  const toggleEventApproval = (id: string, nextStatus: 'Approved' | 'Rejected') => {
    setDeadlines((prev) =>
      prev.map((d) => (d.id === id ? { ...d, approvalStatus: nextStatus } : d))
    );
  };

  const approveAllPendingEvents = () => {
    setDeadlines((prev) =>
      prev.map((d) => (d.approvalStatus === 'Pending' ? { ...d, approvalStatus: 'Approved' } : d))
    );
  };

  const handleRemoveDeadline = (id: string) => {
    setDeadlines((prev) => prev.filter((d) => d.id !== id));
  };

  const submitAction = async (action: 'publish' | 'draft' | 'reject') => {
    setValidationError('');
    if (title.trim().length < 3 || referenceNumber.trim().length < 2) {
      setValidationError('Official title and circular number cannot be empty.');
      return;
    }
    if (action === 'publish' && !shortSummary.trim() && !aiSummary.trim()) {
      setValidationError('Provide a short or detailed summary before publishing to students.');
      return;
    }

    setSavingAction(action);
    try {
      await updateAndPublishCircular(selected.id, {
        title: title.trim(),
        referenceNumber: referenceNumber.trim(),
        targetAudience: targetAudience.trim() || selected.targetAudience,
        shortSummary: shortSummary.trim(),
        aiSummary: aiSummary.trim(),
        studentExplanation: studentExplanation.trim(),
        importantDates,
        requiredActions: actionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        importantInstructions: instructionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        extractedDeadlines: deadlines,
        action,
      });
    } finally {
      setSavingAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Review and Publish
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            AI-generated information never becomes official without administrator verification and approval.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="review-cir-select" className="text-xs text-slate-500">
            Circular:
          </label>
          <select
            id="review-cir-select"
            value={selected.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg max-w-xs"
          >
            {state.circulars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.referenceNumber} — {c.title.slice(0, 32)} ({c.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      {latest.processingStatus === 'Failed' && latest.processingError && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              AI processing reported an error: {latest.processingError}. You can edit fields manually below or retry in Processing Queue.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate(`/admin/processing?circular=${selected.id}`)}
            className="px-3 py-1.5 font-medium bg-white border border-amber-300 rounded-lg hover:bg-amber-100"
          >
            Open Processing Queue
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <DocumentPreview circular={selected} version={latest} />

        {/* Verification & Approval Form */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Administrator Verification</span>
            <span className="text-slate-500">
              AI Source: {latest.analysisSource === 'gemini' ? 'Gemini API' : latest.analysisSource} · Stage:{' '}
              {latest.processingStatus || 'Completed'}
            </span>
          </div>

          <div className="p-5 space-y-4 text-xs">
            {validationError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800">
                {validationError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Official Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Circular Number</label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  className="w-full px-3 py-1.5 font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Audience</label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Short Summary</label>
              <textarea
                rows={2}
                value={shortSummary}
                onChange={(e) => setShortSummary(e.target.value)}
                className="w-full px-3 py-2 leading-relaxed border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Detailed Summary</label>
              <textarea
                rows={3}
                value={aiSummary}
                onChange={(e) => setAiSummary(e.target.value)}
                className="w-full px-3 py-2 leading-relaxed border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Student-Friendly Explanation
              </label>
              <textarea
                rows={3}
                value={studentExplanation}
                onChange={(e) => setStudentExplanation(e.target.value)}
                className="w-full px-3 py-2 leading-relaxed border border-slate-200 rounded-lg"
              />
            </div>

            {/* Editable Important Dates */}
            <div className="space-y-2 pt-1">
              <div className="font-medium text-slate-700">
                Verify Important Dates ({importantDates.length})
              </div>
              {importantDates.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {importantDates.map((d, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-800 font-medium">{d.label}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[11px] text-blue-700 tabular-nums">
                          {d.date}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveImportantDate(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          aria-label={`Remove ${d.label}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                <input
                  type="text"
                  value={newImpLabel}
                  onChange={(e) => setNewImpLabel(e.target.value)}
                  placeholder="Important date label..."
                  className="sm:col-span-3 px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
                <input
                  type="date"
                  value={newImpDate}
                  onChange={(e) => setNewImpDate(e.target.value)}
                  className="sm:col-span-2 px-2 py-1.5 tabular-nums border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddImportantDate}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Required Student Actions (one per line)
                </label>
                <textarea
                  rows={3}
                  value={actionsText}
                  onChange={(e) => setActionsText(e.target.value)}
                  className="w-full px-3 py-2 leading-relaxed border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Key Instructions (one per line)
                </label>
                <textarea
                  rows={3}
                  value={instructionsText}
                  onChange={(e) => setInstructionsText(e.target.value)}
                  className="w-full px-3 py-2 leading-relaxed border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Extracted Dates & Event Approval */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium text-slate-700">
                  Verify Extracted Calendar Events ({deadlines.length})
                </div>
                {deadlines.some((d) => d.approvalStatus === 'Pending') && (
                  <button
                    type="button"
                    onClick={approveAllPendingEvents}
                    className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                  >
                    Approve All Pending
                  </button>
                )}
              </div>

              {deadlines.some((d) => d.approvalStatus === 'Pending') && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                  Pending extracted events remain hidden from student academic calendars until you explicitly approve them.
                </div>
              )}

              {deadlines.length > 0 && (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {deadlines.map((dl) => (
                    <div
                      key={dl.id}
                      className="p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{dl.title}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {formatDate(dl.dueDate)} · {dl.eventType} · {dl.pageReference || 'Page 1'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge status={dl.approvalStatus} />
                        <button
                          type="button"
                          onClick={() => toggleEventApproval(dl.id, 'Approved')}
                          className="px-2 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleEventApproval(dl.id, 'Rejected')}
                          className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveDeadline(dl.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
                          aria-label={`Remove ${dl.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 pt-1">
                <input
                  type="text"
                  value={newDlTitle}
                  onChange={(e) => setNewDlTitle(e.target.value)}
                  placeholder="Add verified calendar event..."
                  className="sm:col-span-3 px-2.5 py-1.5 border border-slate-200 rounded-lg"
                />
                <input
                  type="date"
                  value={newDlDate}
                  onChange={(e) => setNewDlDate(e.target.value)}
                  className="sm:col-span-2 px-2 py-1.5 tabular-nums border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddDeadline}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span>Event type:</span>
                <select
                  value={newDlCat}
                  onChange={(e) => setNewDlCat(e.target.value as EventCategory)}
                  className="px-2 py-0.5 border border-slate-200 rounded bg-white text-slate-700"
                >
                  <option value="Examination Registration">Examination Registration</option>
                  <option value="Internal Assessment">Internal Assessment</option>
                  <option value="Assignment Submission">Assignment Submission</option>
                  <option value="Project Review">Project Review</option>
                  <option value="Fee Payment">Fee Payment</option>
                  <option value="Holiday">Holiday</option>
                  <option value="Academic Event">Academic Event</option>
                </select>
              </div>
            </div>

            {/* Publish / Save Draft / Reject */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => submitAction('reject')}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 disabled:opacity-60 whitespace-nowrap"
              >
                {savingAction === 'reject' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <XCircle className="w-3.5 h-3.5" />
                )}
                <span>Reject</span>
              </button>
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => submitAction('draft')}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                {savingAction === 'draft' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save as Draft</span>
              </button>
              <button
                type="button"
                disabled={savingAction !== null}
                onClick={() => submitAction('publish')}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
              >
                {savingAction === 'publish' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Approve &amp; Publish</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
