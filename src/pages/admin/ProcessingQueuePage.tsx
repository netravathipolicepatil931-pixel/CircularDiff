import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Cpu,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { formatDate } from '../../utils/dateUtils';

export const ProcessingQueuePage: React.FC = () => {
  const {
    state,
    route,
    navigate,
    runCircularAiProcessing,
    addToast,
  } = useApp();

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (route.query.circular) return route.query.circular;
    const queued = state.circulars.find((c) => c.status === 'Processing');
    return queued?.id || state.circulars[0]?.id || '';
  });
  const [runningId, setRunningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (route.query.circular) setSelectedId(route.query.circular);
  }, [route.query.circular]);

  const selected = state.circulars.find((c) => c.id === selectedId) || state.circulars[0];
  const latest = selected ? getLatestVersion(selected) : null;

  const handleRunAiProcessing = async () => {
    if (!selected || !latest) return;
    setErrorMsg('');
    setRunningId(selected.id);
    try {
      await runCircularAiProcessing({
        circularId: selected.id,
        versionId: latest.id,
        title: selected.title,
        referenceNumber: selected.referenceNumber,
        category: selected.category,
        extractedText: latest.rawDocumentText,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI extraction failed.';
      setErrorMsg(msg);
      addToast({ type: 'error', title: 'Processing Error', message: msg });
    } finally {
      setRunningId(null);
    }
  };

  if (!selected || !latest) {
    return (
      <EmptyState
        icon={<Cpu className="w-5 h-5" />}
        title="No circulars in pipeline"
        description="Upload a text-based PDF or DOCX circular to extract text, dates, actions, and summaries."
        actionLabel="Upload Circular"
        onAction={() => navigate('/admin/upload')}
      />
    );
  }

  const displayError = errorMsg || latest.processingError || '';
  const isProcessingNow = runningId === selected.id || latest.processingStatus === 'AI Processing';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Processing and AI Extraction
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Inspect storage status, extracted circular text, structured dates, required actions, and Edge Function results before admin verification.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleRunAiProcessing}
            disabled={isProcessingNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            {isProcessingNow ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
            ) : latest.processingStatus === 'Failed' ? (
              <RefreshCw className="w-3.5 h-3.5 text-rose-600" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span>
              {isProcessingNow
                ? 'Processing via Gemini...'
                : latest.processingStatus === 'Failed'
                ? 'Retry AI Processing'
                : isSupabaseConfigured
                ? 'Run Edge Function Extraction'
                : 'Re-run Gemini Extraction'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate(`/admin/review?circular=${selected.id}`)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <span>Proceed to Review &amp; Publish</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {displayError && (
        <div className="p-4 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Processing Error: </span>
              <span>{displayError}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRunAiProcessing}
            disabled={isProcessingNow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white border border-rose-300 rounded-lg text-slate-900 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Upload Queue List */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-900">
            Document Extraction Queue ({state.circulars.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
            {state.circulars.map((cir) => {
              const v = getLatestVersion(cir);
              const isSelected = cir.id === selected.id;
              return (
                <button
                  key={cir.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(cir.id);
                    setErrorMsg('');
                  }}
                  className={`w-full text-left px-4 py-3.5 space-y-1.5 transition-colors ${
                    isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-600">
                      {cir.referenceNumber} · {v.versionLabel}
                    </span>
                    <StatusBadge status={cir.status} />
                  </div>
                  <div className="text-xs font-semibold text-slate-900 line-clamp-1">{cir.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {v.fileType} · Stage: {v.processingStatus || 'Completed'} ·{' '}
                    {v.extractedDeadlines.length} event(s)
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Structured AI Extraction Results */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-xs">
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-slate-500">
                {selected.referenceNumber} · {latest.fileName} ({latest.fileType})
              </div>
              <h3 className="text-base font-semibold text-slate-900">{selected.title}</h3>
              <div className="text-[11px] text-slate-500">
                Target Audience: {latest.targetAudienceText || selected.targetAudience} · AI Stage:{' '}
                <span className="font-medium text-slate-700">
                  {latest.processingStatus || 'Completed'}
                </span>
              </div>
              {latest.storagePath && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>circular-documents/{latest.storagePath}</span>
                </div>
              )}
            </div>
            <StatusBadge status={selected.status} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="font-semibold text-slate-900">Short Summary (AI)</div>
              <p className="text-slate-700 leading-relaxed">
                {latest.shortSummary || latest.aiSummary || 'Pending AI extraction.'}
              </p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
              <div className="font-semibold text-slate-900">Detailed Summary (AI)</div>
              <p className="text-slate-700 leading-relaxed">
                {latest.aiSummary || 'Pending AI extraction.'}
              </p>
            </div>
          </div>

          {latest.importantDates && latest.importantDates.length > 0 && (
            <div className="space-y-2">
              <div className="font-semibold text-slate-900">
                Important Dates Mentioned ({latest.importantDates.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {latest.importantDates.map((d, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-800">{d.label}</span>
                    <span className="font-mono text-[11px] text-blue-700 tabular-nums shrink-0">
                      {d.date}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="font-semibold text-slate-900">Required Student Actions</div>
              {latest.requiredActions.length === 0 ? (
                <p className="text-slate-500">No explicit actions extracted yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {latest.requiredActions.map((act, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-slate-900">Key Instructions</div>
              {latest.importantInstructions.length === 0 ? (
                <p className="text-slate-500">No special instructions extracted yet.</p>
              ) : (
                <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                  {latest.importantInstructions.map((inst, i) => (
                    <li key={i}>{inst}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-slate-900">
              Extracted Calendar Events ({latest.extractedDeadlines.length})
            </div>
            {latest.extractedDeadlines.length === 0 ? (
              <p className="text-slate-500">No calendar events detected yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {latest.extractedDeadlines.map((ev) => (
                  <div key={ev.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <div className="font-medium text-slate-900">{ev.title}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatDate(ev.dueDate)} · {ev.eventType} · {ev.pageReference || 'Page 1'}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={ev.approvalStatus} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span>Extracted Document Text</span>
            </div>
            <pre className="whitespace-pre-wrap font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-700 max-h-56 overflow-y-auto">
              {latest.rawDocumentText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
