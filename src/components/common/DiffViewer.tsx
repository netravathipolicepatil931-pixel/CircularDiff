import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  FileText,
  GitCompare,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { compareCircularVersionsWithAi } from '../../services/circularService';
import { Circular } from '../../types';
import { formatDate } from '../../utils/dateUtils';
import { compareCircularVersions } from '../../utils/diffUtils';

interface DiffViewerProps {
  circular: Circular;
  studentMode?: boolean;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({ circular, studentMode = false }) => {
  const { saveVersionComparisonNote, addToast } = useApp();
  const versions = circular.versions;

  const [oldVerNum, setOldVerNum] = useState<number>(() =>
    versions.length > 1 ? versions[versions.length - 2].versionNumber : versions[0]?.versionNumber || 1
  );
  const [newVerNum, setNewVerNum] = useState<number>(
    () => versions[versions.length - 1]?.versionNumber || 1
  );
  const [layoutMode, setLayoutMode] = useState<'unified' | 'split' | 'raw'>('split');
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);

  // Sync defaults when switching to a different circular
  useEffect(() => {
    setOldVerNum(
      versions.length > 1
        ? versions[versions.length - 2].versionNumber
        : versions[0]?.versionNumber || 1
    );
    setNewVerNum(versions[versions.length - 1]?.versionNumber || 1);
  }, [circular.id, versions]);

  const oldVer = versions.find((v) => v.versionNumber === oldVerNum) || versions[0];
  const newVer =
    versions.find((v) => v.versionNumber === newVerNum) || versions[versions.length - 1];

  const report = useMemo(() => {
    if (!oldVer || !newVer) return null;
    return compareCircularVersions(oldVer, newVer);
  }, [oldVer, newVer]);

  if (!report || !oldVer || !newVer) {
    return null;
  }

  const pairKey = `${oldVer.versionNumber}->${newVer.versionNumber}`;
  const aiComparison = newVer.versionComparisons?.[pairKey];

  const displayedClauses = onlyChanged
    ? report.clauses.filter((c) => c.status !== 'unchanged')
    : report.clauses;

  const displayedLines = onlyChanged
    ? report.lineDiff.filter((l) => l.type !== 'same')
    : report.lineDiff;

  const changedDeadlines = report.deadlineChanges.filter((d) => d.status !== 'unchanged');

  const handleGenerateAiExplanation = async () => {
    if (!oldVer.rawDocumentText || !newVer.rawDocumentText) return;
    setGeneratingAi(true);
    try {
      const note = await compareCircularVersionsWithAi({
        circularId: circular.id,
        circularNumber: circular.referenceNumber,
        title: circular.title,
        oldVersionLabel: oldVer.versionLabel,
        newVersionLabel: newVer.versionLabel,
        oldVersionNumber: oldVer.versionNumber,
        newVersionNumber: newVer.versionNumber,
        newVersionId: newVer.id,
        oldText: oldVer.rawDocumentText,
        newText: newVer.rawDocumentText,
        diffSummaryText: `${report.studentFriendlySummary}\n${report.keyHighlights.join('\n')}`,
      });
      saveVersionComparisonNote(circular.id, newVer.id, note);
      addToast({
        type: 'success',
        title: 'Student-friendly change summary generated',
      });
    } catch (err) {
      addToast({
        type: 'info',
        title: 'Showing deterministic diff summary',
        message:
          err instanceof Error
            ? err.message
            : 'AI explanation unavailable; extracted-text comparison remains complete.',
      });
    } finally {
      setGeneratingAi(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="old-ver-select" className="text-xs font-medium text-slate-500">
              Old Version
            </label>
            <select
              id="old-ver-select"
              value={oldVer.versionNumber}
              onChange={(e) => setOldVerNum(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              {versions.map((v) => (
                <option key={v.versionNumber} value={v.versionNumber}>
                  {v.versionLabel} ({formatDate(v.uploadedAt || v.publishedAt)})
                </option>
              ))}
            </select>
          </div>

          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />

          <div className="flex items-center gap-2">
            <label htmlFor="new-ver-select" className="text-xs font-medium text-slate-500">
              New Version
            </label>
            <select
              id="new-ver-select"
              value={newVer.versionNumber}
              onChange={(e) => setNewVerNum(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              {versions.map((v) => (
                <option key={v.versionNumber} value={v.versionNumber}>
                  {v.versionLabel} ({formatDate(v.uploadedAt || v.publishedAt)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyChanged}
              onChange={(e) => setOnlyChanged(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Changes only</span>
          </label>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLayoutMode('split')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                layoutMode === 'split'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Side by Side
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('unified')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                layoutMode === 'unified'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unified Inline
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('raw')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                layoutMode === 'raw'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Extracted Text Diff
            </button>
          </div>
        </div>
      </div>

      {/* Summary metrics + Student-Friendly Explanation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <GitCompare className="w-4 h-4 text-blue-600" />
            <span>
              {circular.referenceNumber}: {oldVer.versionLabel} to {newVer.versionLabel}
            </span>
            {report.comparedFromRawText && (
              <span className="text-[11px] font-normal text-slate-500">
                · Compared from extracted document text
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <Plus className="w-3.5 h-3.5" /> Added: {report.summary.addedCount}
            </span>
            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
              <Minus className="w-3.5 h-3.5" /> Removed: {report.summary.removedCount}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
              <RefreshCw className="w-3.5 h-3.5" /> Modified: {report.summary.modifiedCount}
            </span>
            <span className="text-slate-500">Unchanged: {report.summary.unchangedCount}</span>
          </div>
        </div>

        {/* Student-friendly explanation card */}
        <div className="p-4 rounded-lg bg-blue-50/50 border border-blue-200 text-xs text-slate-700 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-slate-900">
              {aiComparison
                ? 'Student-Friendly Explanation of Changes (AI-Assisted · Verified Against Extracted Text)'
                : studentMode
                ? 'What Changed for Students'
                : 'Student-Friendly Change Summary'}
            </div>

            {oldVer.versionNumber !== newVer.versionNumber && (
              <button
                type="button"
                onClick={handleGenerateAiExplanation}
                disabled={generatingAi}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-blue-200 rounded-md text-blue-800 hover:bg-blue-100/50 disabled:opacity-60"
              >
                {generatingAi ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>
                  {generatingAi
                    ? 'Generating...'
                    : aiComparison
                    ? 'Refresh AI Explanation'
                    : 'Generate AI Explanation'}
                </span>
              </button>
            )}
          </div>

          <p className="leading-relaxed text-slate-800">
            {aiComparison?.studentExplanation || report.studentFriendlySummary}
          </p>

          {(aiComparison?.keyHighlights?.length || report.keyHighlights.length) > 0 && (
            <ul className="space-y-1 pt-1 border-t border-blue-200/70">
              {(aiComparison?.keyHighlights?.length
                ? aiComparison.keyHighlights
                : report.keyHighlights
              ).map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-[11px] text-slate-700">
                  <span className="text-blue-600 font-bold mt-0.5">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          {report.pageReferencesCited.length > 0 && (
            <div className="text-[11px] text-slate-500 font-mono">
              Cited document page references: {report.pageReferencesCited.join(', ')}
            </div>
          )}
        </div>

        {/* Updated deadlines diff block */}
        {changedDeadlines.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-slate-900">Updated Deadlines &amp; Dates</div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {changedDeadlines.map((dl, idx) => (
                <div
                  key={`${dl.title}-${idx}`}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-medium text-slate-900">{dl.title}</span>
                    {dl.pageRef && (
                      <span className="text-[11px] font-mono text-slate-400">({dl.pageRef})</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    {dl.status === 'added' && (
                      <span className="text-emerald-700 font-medium">
                        Added: {formatDate(dl.newDate || '')}
                      </span>
                    )}
                    {dl.status === 'removed' && (
                      <span className="text-rose-700 font-medium line-through">
                        Removed: {formatDate(dl.oldDate || '')}
                      </span>
                    )}
                    {dl.status === 'modified' && (
                      <span className="text-amber-700 font-medium">
                        Modified: {formatDate(dl.oldDate || '')} to {formatDate(dl.newDate || '')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Diff View: Literal Extracted Text Diff OR Section Diff */}
      {layoutMode === 'raw' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs font-semibold text-slate-900">
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              Line-by-Line Extracted Document Text Comparison
            </span>
            <span className="font-mono text-[11px] font-normal text-slate-500">
              {oldVer.fileName} vs {newVer.fileName}
            </span>
          </div>

          {displayedLines.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No extracted text differences found between {oldVer.versionLabel} and{' '}
              {newVer.versionLabel}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 font-mono text-[11px]">
              {displayedLines.map((line, idx) => (
                <div
                  key={idx}
                  className={`px-4 py-2 flex items-start gap-3 ${
                    line.type === 'added'
                      ? 'bg-emerald-50/80 text-emerald-950'
                      : line.type === 'removed'
                      ? 'bg-rose-50/80 text-rose-900'
                      : 'bg-white text-slate-600'
                  }`}
                >
                  <span className="w-5 shrink-0 font-bold select-none">
                    {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                  </span>
                  <span className="flex-1 whitespace-pre-wrap leading-relaxed">
                    {line.text}
                  </span>
                  {line.pageRef && (
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {line.pageRef}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : displayedClauses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          No section differences found between {oldVer.versionLabel} and {newVer.versionLabel}.
        </div>
      ) : (
        <div className="space-y-3">
          {displayedClauses.map((item, idx) => {
            const statusStyle =
              item.status === 'added'
                ? 'border-emerald-200 bg-emerald-50/30'
                : item.status === 'removed'
                ? 'border-rose-200 bg-rose-50/30'
                : item.status === 'modified'
                ? 'border-amber-200 bg-amber-50/20'
                : 'border-slate-200 bg-white';

            const badge =
              item.status === 'added' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Plus className="w-3.5 h-3.5" /> Added Section
                </span>
              ) : item.status === 'removed' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                  <Minus className="w-3.5 h-3.5" /> Removed Section
                </span>
              ) : item.status === 'modified' ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                  <RefreshCw className="w-3.5 h-3.5" /> Modified Section
                </span>
              ) : (
                <span className="text-xs text-slate-400">Unchanged</span>
              );

            const pageLabel =
              item.pageRefOld && item.pageRefNew && item.pageRefOld !== item.pageRefNew
                ? `${item.pageRefOld} → ${item.pageRefNew}`
                : item.pageRefNew || item.pageRefOld || null;

            return (
              <div
                key={`${item.clauseNumber}-${item.status}-${idx}`}
                className={`border rounded-xl overflow-hidden ${statusStyle}`}
              >
                <div className="px-4 py-2.5 border-b border-slate-200/70 bg-white/80 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <span className="font-mono text-slate-500">
                      Section {item.clauseNumber || idx + 1}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span>{item.heading}</span>
                    {pageLabel && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-[11px] font-mono text-slate-500">{pageLabel}</span>
                      </>
                    )}
                  </div>
                  {badge}
                </div>

                {layoutMode === 'split' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200/70">
                    <div className="p-4 text-xs leading-relaxed">
                      <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                        {oldVer.versionLabel}
                        {item.pageRefOld ? ` (${item.pageRefOld})` : ''}
                      </div>
                      {item.oldClause ? (
                        <p
                          className={
                            item.status === 'removed'
                              ? 'text-rose-800 line-through bg-rose-50 px-2 py-1 rounded'
                              : item.status === 'modified'
                              ? 'text-slate-700 bg-rose-50/40 px-2 py-1 rounded'
                              : 'text-slate-600'
                          }
                        >
                          {item.oldClause.text}
                        </p>
                      ) : (
                        <p className="italic text-slate-400">Not present in {oldVer.versionLabel}</p>
                      )}
                    </div>

                    <div className="p-4 text-xs leading-relaxed">
                      <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                        {newVer.versionLabel}
                        {item.pageRefNew ? ` (${item.pageRefNew})` : ''}
                      </div>
                      {item.newClause ? (
                        item.status === 'modified' && item.wordTokens ? (
                          <p className="text-slate-800 leading-relaxed">
                            {item.wordTokens.map((tok, i) =>
                              tok.type === 'same' ? (
                                <span key={i}>{tok.text} </span>
                              ) : tok.type === 'added' ? (
                                <span
                                  key={i}
                                  className="bg-emerald-100 text-emerald-900 font-medium px-1 rounded mx-0.5"
                                >
                                  {tok.text}{' '}
                                </span>
                              ) : null
                            )}
                          </p>
                        ) : (
                          <p
                            className={
                              item.status === 'added'
                                ? 'text-emerald-900 bg-emerald-50 px-2 py-1 rounded font-medium'
                                : 'text-slate-700'
                            }
                          >
                            {item.newClause.text}
                          </p>
                        )
                      ) : (
                        <p className="italic text-slate-400">Removed in {newVer.versionLabel}</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 text-xs leading-relaxed bg-white/60">
                    {item.status === 'modified' && item.wordTokens ? (
                      <p className="text-slate-800">
                        {item.wordTokens.map((tok, i) => {
                          if (tok.type === 'same') return <span key={i}>{tok.text} </span>;
                          if (tok.type === 'removed') {
                            return (
                              <span
                                key={i}
                                className="bg-rose-100 text-rose-800 line-through px-1 rounded mx-0.5"
                              >
                                {tok.text}{' '}
                              </span>
                            );
                          }
                          return (
                            <span
                              key={i}
                              className="bg-emerald-100 text-emerald-900 font-medium px-1 rounded mx-0.5"
                            >
                              {tok.text}{' '}
                            </span>
                          );
                        })}
                      </p>
                    ) : item.status === 'added' && item.newClause ? (
                      <p className="bg-emerald-50 text-emerald-900 px-2.5 py-1.5 rounded">
                        Added: {item.newClause.text}
                      </p>
                    ) : item.status === 'removed' && item.oldClause ? (
                      <p className="bg-rose-50 text-rose-800 line-through px-2.5 py-1.5 rounded">
                        Removed: {item.oldClause.text}
                      </p>
                    ) : (
                      <p className="text-slate-600">{item.newClause?.text || item.oldClause?.text}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
