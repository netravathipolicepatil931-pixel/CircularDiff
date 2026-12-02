import React, { useEffect, useState } from 'react';
import { Clock, Eye, FileText, GitCompare, ShieldCheck, Upload, User } from 'lucide-react';
import { DiffViewer } from '../../components/common/DiffViewer';
import { DocumentPreview } from '../../components/common/DocumentPreview';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApp } from '../../context/AppContext';
import { CircularVersion, UserRole } from '../../types';
import { formatDateTime } from '../../utils/dateUtils';

export const VersionHistoryPage: React.FC = () => {
  const { state, currentUser, route, navigate } = useApp();
  const isStudent = currentUser?.role === UserRole.STUDENT;

  const available = isStudent
    ? state.circulars.filter((c) => c.status === 'Published')
    : state.circulars;

  const multiVersion = available.filter((c) => c.versions.length > 1);

  const [selectedId, setSelectedId] = useState<string>(() => {
    if (route.query.circular) return route.query.circular;
    return multiVersion[0]?.id || available[0]?.id || '';
  });

  const [inspectedVersion, setInspectedVersion] = useState<CircularVersion | null>(null);

  useEffect(() => {
    if (route.query.circular) setSelectedId(route.query.circular);
  }, [route.query.circular]);

  const selected = available.find((c) => c.id === selectedId) || available[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Version History and Comparison
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Inspect preserved original and revised circular documents, SHA-256 checksums, page references, and section-by-section diffs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {available.length > 0 && (
            <select
              value={selected?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg max-w-xs"
            >
              {available.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.referenceNumber} ({c.versions.length} ver) — {c.title.slice(0, 32)}
                </option>
              ))}
            </select>
          )}

          {!isStudent && selected && (
            <button
              type="button"
              onClick={() => navigate(`/admin/upload?supersedes=${selected.id}`)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Revised Version</span>
            </button>
          )}
        </div>
      </div>

      {!selected ? (
        <EmptyState
          icon={<GitCompare className="w-5 h-5" />}
          title="No circulars available for comparison"
          description="Upload or publish a circular to inspect version history and comparisons."
        />
      ) : (
        <>
          {/* Preserved Version Timeline Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  Preserved Publication &amp; Document History ({selected.versions.length} immutable version
                  {selected.versions.length > 1 ? 's' : ''})
                </span>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="divide-y divide-slate-100">
              {selected.versions
                .slice()
                .reverse()
                .map((ver) => (
                  <div
                    key={ver.id}
                    className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {ver.versionLabel}
                        </span>
                        {ver.versionNumber === selected.currentVersion && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            Current Active Version
                          </span>
                        )}
                        <span className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          {ver.fileName} ({ver.fileType})
                        </span>
                        {ver.fileHash && (
                          <span className="font-mono text-[10px] text-slate-400">
                            SHA-256: {ver.fileHash.slice(0, 12)}...
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600">{ver.changeNote}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-400" />
                        {ver.uploadedBy}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatDateTime(ver.uploadedAt || ver.publishedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectedVersion(ver)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Inspect Document</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <DiffViewer circular={selected} studentMode={isStudent} />

          <Modal
            open={Boolean(inspectedVersion)}
            onClose={() => setInspectedVersion(null)}
            title={
              inspectedVersion
                ? `${selected.referenceNumber} — ${inspectedVersion.versionLabel} (${inspectedVersion.fileName})`
                : 'Preserved Version Document'
            }
            subtitle={
              inspectedVersion?.fileHash
                ? `SHA-256: ${inspectedVersion.fileHash}`
                : undefined
            }
            maxWidthClass="max-w-4xl"
          >
            {inspectedVersion && (
              <DocumentPreview circular={selected} version={inspectedVersion} />
            )}
          </Modal>
        </>
      )}
    </div>
  );
};
