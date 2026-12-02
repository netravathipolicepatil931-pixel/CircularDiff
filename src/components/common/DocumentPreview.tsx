import React, { useEffect, useState } from 'react';
import { Download, FileText, Lock, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { getCircularDocumentSignedUrl } from '../../services/supabaseDataService';
import { Circular, CircularVersion } from '../../types';
import { formatDate } from '../../utils/dateUtils';
import { StatusBadge } from './StatusBadge';

interface DocumentPreviewProps {
  circular: Circular;
  version: CircularVersion;
}

export const DocumentPreview: React.FC<DocumentPreviewProps> = ({ circular, version }) => {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [signedUrlError, setSignedUrlError] = useState('');
  const [loadingUrl, setLoadingUrl] = useState(false);

  const previewUrl = version.fileBlobUrl || signedUrl;

  const [viewMode, setViewMode] = useState<'structured' | 'raw' | 'pdf'>(
    previewUrl && version.fileType === 'PDF' ? 'pdf' : 'structured'
  );

  useEffect(() => {
    let active = true;
    setSignedUrl(null);
    setSignedUrlError('');

    if (
      !version.fileBlobUrl &&
      version.storagePath &&
      isSupabaseConfigured &&
      !version.storagePath.startsWith('uploads/')
    ) {
      setLoadingUrl(true);
      getCircularDocumentSignedUrl(version.storagePath)
        .then((url) => {
          if (active) {
            setSignedUrl(url);
            if (version.fileType === 'PDF') {
              setViewMode('pdf');
            }
          }
        })
        .catch((err) => {
          if (active) {
            setSignedUrlError(
              err instanceof Error ? err.message : 'Unable to fetch private document URL.'
            );
          }
        })
        .finally(() => {
          if (active) setLoadingUrl(false);
        });
    }

    return () => {
      active = false;
    };
  }, [version.fileBlobUrl, version.fileType, version.id, version.storagePath]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          <FileText className="w-4 h-4 text-slate-500" />
          <span>Official Source Document</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {previewUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={version.fileName}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span>Original File</span>
            </a>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('structured')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'structured'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Clauses &amp; Pages
            </button>
            <button
              type="button"
              onClick={() => setViewMode('raw')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'raw'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Extracted Text
            </button>
            {previewUrl && version.fileType === 'PDF' && (
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'pdf'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                PDF Frame
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4 text-xs">
        {/* Official document letterhead */}
        <div className="pb-4 border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Official University Record · Authoritative Source</span>
              </div>
              <h3 className="text-base font-bold text-slate-900">{circular.title}</h3>
            </div>
            <StatusBadge status={circular.status} />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span className="font-mono text-slate-700">{circular.referenceNumber}</span>
            <span>·</span>
            <span>{version.versionLabel}</span>
            <span>·</span>
            <span>{circular.department}</span>
            <span>·</span>
            <span className="tabular-nums">Effective {formatDate(circular.effectiveDate)}</span>
            <span>·</span>
            <span className="font-mono">{version.fileName}</span>
          </div>

          {version.storagePath && (
            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 font-mono">
              <Lock className="w-3 h-3 text-slate-400" />
              <span>
                Private bucket: circular-documents/{version.storagePath}
                {loadingUrl ? ' · signing URL...' : ''}
              </span>
            </div>
          )}
          {signedUrlError && (
            <div className="text-[11px] text-amber-700">{signedUrlError}</div>
          )}
        </div>

        {viewMode === 'pdf' && previewUrl ? (
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-100">
            <iframe
              src={previewUrl}
              title={version.fileName}
              className="w-full h-[520px]"
            />
          </div>
        ) : viewMode === 'raw' ? (
          <pre className="whitespace-pre-wrap font-mono text-[11px] text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4 max-h-[480px] overflow-y-auto">
            {version.rawDocumentText}
          </pre>
        ) : version.clauses.length > 0 ? (
          <div className="space-y-3">
            {version.clauses.map((cl) => (
              <div
                key={cl.id}
                className="p-3.5 bg-slate-50/60 border border-slate-200 rounded-lg space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    Clause {cl.clauseNumber}: {cl.heading}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {cl.pageReference || 'Page 1'}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{cl.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <pre className="whitespace-pre-wrap font-sans text-slate-700 leading-relaxed">
            {version.rawDocumentText}
          </pre>
        )}
      </div>
    </div>
  );
};
