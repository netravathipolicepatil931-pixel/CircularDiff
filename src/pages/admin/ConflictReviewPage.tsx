import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Scale,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { DocumentPreview } from '../../components/common/DocumentPreview';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { scanConflictsWithServer } from '../../services/circularService';
import { ConflictResolutionDecision, ConflictReviewStatus } from '../../types';
import { scanPublishedCircularConflicts } from '../../utils/conflictUtils';
import { formatDateTime } from '../../utils/dateUtils';

export const ConflictReviewPage: React.FC = () => {
  const { state, reviewConflict, addDetectedConflicts, addToast } = useApp();

  const [statusFilter, setStatusFilter] = useState<'ALL' | ConflictReviewStatus>('ALL');
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [decisionMap, setDecisionMap] = useState<
    Record<string, ConflictResolutionDecision>
  >({});
  const [expandedDocsMap, setExpandedDocsMap] = useState<Record<string, boolean>>({});
  const [scanning, setScanning] = useState(false);

  const filtered = useMemo(() => {
    return state.conflicts.filter(
      (cf) => statusFilter === 'ALL' || cf.reviewStatus === statusFilter
    );
  }, [state.conflicts, statusFilter]);

  const handleRunRuleAndAiScan = async () => {
    setScanning(true);
    try {
      const publishedCirculars = state.circulars.filter((c) => c.status === 'Published');
      const ruleMatches = scanPublishedCircularConflicts(publishedCirculars);
      let totalAdded = addDetectedConflicts(ruleMatches);

      if (publishedCirculars.length >= 2) {
        try {
          const aiMatches = await scanConflictsWithServer(publishedCirculars);
          totalAdded += addDetectedConflicts(aiMatches);
        } catch (err) {
          addToast({
            type: 'info',
            title: 'Rule-based scan complete',
            message:
              err instanceof Error
                ? err.message
                : 'AI conflict suggestions unavailable; rule checks ran across published circulars.',
          });
        }
      }

      addToast({
        type: 'success',
        title:
          totalAdded > 0
            ? `Flagged ${totalAdded} potential conflict(s) for review`
            : 'No new conflicts flagged across published circulars',
      });
    } finally {
      setScanning(false);
    }
  };

  const resolveAuthoritativeCircularId = (
    decision: ConflictResolutionDecision,
    cirAId: string,
    cirBId: string
  ): string | undefined => {
    if (decision === 'Circular A Authoritative') return cirAId;
    if (decision === 'Circular B Authoritative') return cirBId;
    return undefined;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">Conflict Review</h2>
          <p className="text-xs text-slate-500 mt-1">
            Review potential conflicting dates and instructions flagged across published circulars.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunRuleAndAiScan}
          disabled={scanning}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{scanning ? 'Scanning Published Circulars...' : 'Scan Published Circulars'}</span>
        </button>
      </div>

      {/* Explicit human-authority policy reminder */}
      <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl flex items-start gap-2.5 text-xs text-slate-700">
        <Scale className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900">Human Authority Policy: </span>
          AI and rule checks suggest potential conflicts only and never decide which circular governs. Administrators must inspect the source documents and record the authoritative policy decision.
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['ALL', 'Pending Review', 'Confirmed', 'Dismissed', 'Resolved'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === tab
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab === 'ALL' ? `All (${state.conflicts.length})` : tab}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<AlertTriangle className="w-5 h-5" />}
          title="No conflicts in this view"
          description="Run a conflict scan across published circulars or switch filter tabs."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((cf) => {
            const cirA = state.circulars.find((c) => c.id === cf.circularAId);
            const cirB = state.circulars.find((c) => c.id === cf.circularBId);
            const noteValue = notesMap[cf.id] ?? cf.adminNotes;
            const decisionValue: ConflictResolutionDecision =
              decisionMap[cf.id] ?? cf.resolutionDecision ?? 'None';
            const docsExpanded = Boolean(expandedDocsMap[cf.id]);

            return (
              <div
                key={cf.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <StatusBadge status={cf.severity} />
                    <StatusBadge status={cf.reviewStatus} />
                    <span className="text-[11px] text-slate-500">
                      {cf.detectedBy === 'gemini'
                        ? 'Suggested by Gemini AI (Advisory)'
                        : 'Flagged by Rule Engine'}{' '}
                      · {formatDateTime(cf.createdAt)}
                    </span>
                  </div>

                  {(cirA || cirB) && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDocsMap((prev) => ({ ...prev, [cf.id]: !prev[cf.id] }))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {docsExpanded ? 'Hide Source Documents' : 'Inspect Source Documents'}
                      </span>
                    </button>
                  )}
                </div>

                <p className="text-sm font-semibold text-slate-900">{cf.conflictDescription}</p>

                {/* Side-by-side conflicting statements with page references */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        Circular A: {cirA?.referenceNumber || cf.circularAId}
                      </span>
                      <span className="font-mono text-slate-500">{cf.pageRefA}</span>
                    </div>
                    <div className="font-medium text-slate-900">{cirA?.title}</div>
                    <p className="text-slate-600 leading-relaxed">{cf.statementA}</p>
                    {cf.authoritativeCircularId && cf.authoritativeCircularId === cirA?.id && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Marked Authoritative by Admin</span>
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        Circular B: {cirB?.referenceNumber || cf.circularBId}
                      </span>
                      <span className="font-mono text-slate-500">{cf.pageRefB}</span>
                    </div>
                    <div className="font-medium text-slate-900">{cirB?.title}</div>
                    <p className="text-slate-600 leading-relaxed">{cf.statementB}</p>
                    {cf.authoritativeCircularId && cf.authoritativeCircularId === cirB?.id && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Marked Authoritative by Admin</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Expandable Full Source Documents Comparison */}
                {docsExpanded && (
                  <div className="pt-2 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {cirA ? (
                      <DocumentPreview circular={cirA} version={getLatestVersion(cirA)} />
                    ) : (
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-500">
                        Circular A source document unavailable.
                      </div>
                    )}
                    {cirB ? (
                      <DocumentPreview circular={cirB} version={getLatestVersion(cirB)} />
                    ) : (
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-500">
                        Circular B source document unavailable.
                      </div>
                    )}
                  </div>
                )}

                {/* Authoritative Determination & Resolution Notes */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Authoritative Determination (Admin Decision)
                      </label>
                      <select
                        value={decisionValue}
                        onChange={(e) =>
                          setDecisionMap((prev) => ({
                            ...prev,
                            [cf.id]: e.target.value as ConflictResolutionDecision,
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        <option value="None">Not decided yet</option>
                        <option value="Circular A Authoritative">
                          {cirA?.referenceNumber || 'Circular A'} is Authoritative
                        </option>
                        <option value="Circular B Authoritative">
                          {cirB?.referenceNumber || 'Circular B'} is Authoritative
                        </option>
                        <option value="Clarification Issued">Clarification Notice Issued</option>
                        <option value="Superseded">Superseded by Revised Version</option>
                        <option value="False Positive">False Positive / Compatible</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">
                        Administrator Resolution Notes
                      </label>
                      <input
                        type="text"
                        value={noteValue}
                        onChange={(e) =>
                          setNotesMap((prev) => ({ ...prev, [cf.id]: e.target.value }))
                        }
                        placeholder="Document why a circular governs or record follow-up corrective action..."
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        reviewConflict(
                          cf.id,
                          'Dismissed',
                          noteValue,
                          decisionValue === 'None' ? 'False Positive' : decisionValue,
                          resolveAuthoritativeCircularId(
                            decisionValue,
                            cf.circularAId,
                            cf.circularBId
                          )
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Dismiss False Positive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewConflict(
                          cf.id,
                          'Confirmed',
                          noteValue,
                          decisionValue,
                          resolveAuthoritativeCircularId(
                            decisionValue,
                            cf.circularAId,
                            cf.circularBId
                          )
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Confirm Conflict</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewConflict(
                          cf.id,
                          'Resolved',
                          noteValue,
                          decisionValue,
                          resolveAuthoritativeCircularId(
                            decisionValue,
                            cf.circularAId,
                            cf.circularBId
                          )
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Reviewed &amp; Resolved</span>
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
