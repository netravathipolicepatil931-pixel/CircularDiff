import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { buildLocalDemoDraft } from '../../services/circularService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { CircularCategory, CircularPriority } from '../../types';
import {
  DuplicateCandidate,
  findDuplicateCandidates,
  parseUploadedDocument,
} from '../../utils/documentParser';
import { countMeaningfulChars } from '../../utils/documentValidation';

const SAMPLE_DOC_TEXT = `[Page 1]
1. Examination Registration Deadline: Semester 6 students must complete online exam registration by December 10, 2026 at 5:00 PM on the Banner Portal.
2. Practical Examination Window: Rescheduled practical evaluations will be conducted between December 11, 2026 and December 13, 2026 in Turing Block Labs 201–204.
3. Attendance Eligibility: Minimum 75% attendance is mandatory for practical clearance.`;

type PipelineStep = 'idle' | 'uploading' | 'saving' | 'ai_processing' | 'done' | 'error';

export const UploadCircularPage: React.FC = () => {
  const {
    state,
    backendStatus,
    route,
    saveUploadedCircular,
    runCircularAiProcessing,
    navigate,
    addToast,
  } = useApp();

  const preselectedSupersedes = route.query.supersedes || '';

  const [supersedesId, setSupersedesId] = useState(preselectedSupersedes);
  const [title, setTitle] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('PCU/CSE/2026/025');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || '');
  const [programmeId, setProgrammeId] = useState(state.programmes[0]?.id || '');
  const [targetSemester, setTargetSemester] = useState('Semester 6');
  const [academicYear, setAcademicYear] = useState('2026-27');
  const [targetAudience, setTargetAudience] = useState('B.Tech CSE Semester 6 students');
  const [category, setCategory] = useState<CircularCategory>('Examination');
  const [priority, setPriority] = useState<CircularPriority>('High');
  const [publicationDate, setPublicationDate] = useState('2026-12-02');
  const [effectiveDate, setEffectiveDate] = useState('2026-12-02');
  const [changeNote, setChangeNote] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | undefined>(undefined);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<'PDF' | 'DOCX' | 'TEXT'>('TEXT');
  const [fileSizeBytes, setFileSizeBytes] = useState<number | undefined>(undefined);
  const [mimeType, setMimeType] = useState<string | undefined>(undefined);
  const [fileHash, setFileHash] = useState('');
  const [fileBlobUrl, setFileBlobUrl] = useState<string | undefined>(undefined);
  const [pageCount, setPageCount] = useState<number>(1);
  const [rawText, setRawText] = useState('');
  const [parsingFile, setParsingFile] = useState(false);

  const [duplicateCandidates, setDuplicateCandidates] = useState<DuplicateCandidate[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>('idle');
  const [pipelineError, setPipelineError] = useState('');
  const [persistedTarget, setPersistedTarget] = useState<{
    circularId: string;
    versionId: string;
    storagePath?: string;
  } | null>(null);

  const supersedingTarget = supersedesId
    ? state.circulars.find((c) => c.id === supersedesId)
    : undefined;
  const supersedingLatest = supersedingTarget
    ? getLatestVersion(supersedingTarget)
    : undefined;

  useEffect(() => {
    if (route.query.supersedes) {
      setSupersedesId(route.query.supersedes);
    }
  }, [route.query.supersedes]);

  useEffect(() => {
    if (!departmentId && state.departments.length > 0) {
      setDepartmentId(state.departments[0].id);
    }
    if (!programmeId && state.programmes.length > 0) {
      setProgrammeId(state.programmes[0].id);
    }
  }, [departmentId, programmeId, state.departments, state.programmes]);

  useEffect(() => {
    if (supersedesId) {
      const target = state.circulars.find((c) => c.id === supersedesId);
      if (target) {
        const fallbackProgId =
          state.programmes.find((p) => p.programmeCode === 'ALL')?.id ||
          state.programmes[0]?.id ||
          '';
        setTitle(target.title);
        setReferenceNumber(target.referenceNumber);
        setDepartmentId(target.departmentId);
        setProgrammeId(target.programmeId || fallbackProgId);
        setTargetSemester(target.targetSemester);
        setAcademicYear(target.academicYear);
        setTargetAudience(target.targetAudience);
        setCategory(target.category);
        setPriority(target.priority);
        setPersistedTarget(null);
      }
    }
  }, [state.circulars, state.programmes, supersedesId]);

  useEffect(() => {
    const matches = findDuplicateCandidates({
      fileHash,
      referenceNumber,
      title,
      departmentId,
      category,
      targetSemester,
      rawText,
      supersedingCircularId: supersedesId || undefined,
      existingCirculars: state.circulars,
    });
    setDuplicateCandidates(matches);
  }, [
    category,
    departmentId,
    fileHash,
    rawText,
    referenceNumber,
    state.circulars,
    supersedesId,
    targetSemester,
    title,
  ]);

  const topDuplicate = duplicateCandidates[0] || null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingFile(true);
    setPipelineError('');
    setPipelineStep('idle');
    setPersistedTarget(null);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.file;
      delete next.rawText;
      return next;
    });

    try {
      const parsed = await parseUploadedDocument(file);
      setSelectedFile(file);
      setFileName(parsed.fileName);
      setFileType(parsed.fileType);
      setFileSizeBytes(parsed.fileSizeBytes);
      setMimeType(parsed.mimeType);
      setFileHash(parsed.fileHash);
      setFileBlobUrl(parsed.blobUrl);
      setPageCount(parsed.pageCount);
      setRawText(parsed.extractedText);

      if (!title.trim() && !supersedesId) {
        setTitle(file.name.replace(/\.(pdf|docx)$/i, '').replace(/[_-]+/g, ' '));
      }
      addToast({
        type: 'info',
        title: `${parsed.fileType} text extracted (${parsed.pageCount} page${parsed.pageCount > 1 ? 's' : ''})`,
        message: 'Selectable text and SHA-256 checksum verified.',
      });
    } catch (err) {
      setSelectedFile(undefined);
      setFileName('');
      setFileHash('');
      setFileBlobUrl(undefined);
      setErrors((prev) => ({
        ...prev,
        file: err instanceof Error ? err.message : 'Unable to process selected file.',
      }));
    } finally {
      setParsingFile(false);
    }
  };

  const loadSample = () => {
    setSelectedFile(undefined);
    setFileName('CSE_Practical_Reschedule_Sample.txt');
    setFileType('TEXT');
    setFileSizeBytes(SAMPLE_DOC_TEXT.length);
    setMimeType('text/plain');
    setFileHash(`sample-hash-${Date.now()}`);
    setFileBlobUrl(undefined);
    setPageCount(1);
    if (!supersedesId) {
      setTitle('Autumn 2026 Exam Registration & Lab Practical Reschedule');
      setReferenceNumber('PCU/CSE/2026/025');
      setCategory('Examination');
      setPriority('High');
    }
    setRawText(SAMPLE_DOC_TEXT);
    setErrors({});
    setPipelineError('');
    setPipelineStep('idle');
    setPersistedTarget(null);
  };

  const copyPreviousVersionText = () => {
    if (!supersedingLatest) return;
    setRawText(supersedingLatest.rawDocumentText);
    setFileType('TEXT');
    setFileName(`${supersedingTarget?.referenceNumber.replace(/\//g, '_')}_v${(supersedingTarget?.currentVersion || 1) + 1}_revised.txt`);
    setFileHash(`manual-rev-${Date.now()}`);
    setSelectedFile(undefined);
    setFileBlobUrl(undefined);
    addToast({
      type: 'info',
      title: `Copied ${supersedingLatest.versionLabel} text`,
      message: 'Edit the revised clauses below or upload a new PDF/DOCX document.',
    });
  };

  const validateForm = () => {
    const next: Record<string, string> = {};
    if (title.trim().length < 4) next.title = 'Circular title is required (min 4 characters).';
    if (referenceNumber.trim().length < 3) next.referenceNumber = 'Circular number is required.';
    if (countMeaningfulChars(rawText) < 20) {
      next.rawText =
        'Upload a text-based PDF/DOCX document or enter at least 20 characters of circular text.';
    }
    if (isSupabaseConfigured && !selectedFile && fileType !== 'TEXT') {
      next.file = 'Select a valid PDF or DOCX document before uploading to Storage.';
    }
    if (supersedesId && changeNote.trim().length < 4) {
      next.changeNote = 'Provide a revision change note describing what updated.';
    }
    if (
      supersedesId &&
      topDuplicate?.matchType === 'same_circular_hash'
    ) {
      next.file =
        'This file has the exact same SHA-256 hash as an already preserved version of this circular. Upload the modified document instead.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const getAudienceMeta = () => {
    const dept = state.departments.find((d) => d.id === departmentId);
    const prog = state.programmes.find((p) => p.id === programmeId);
    return {
      department: dept?.departmentName || 'All Departments',
      programme: prog?.programmeName || 'All Programmes',
    };
  };

  const executePipeline = async (existingSaved?: {
    circularId: string;
    versionId: string;
    storagePath?: string;
  }) => {
    setPipelineError('');
    let target = existingSaved || persistedTarget;

    try {
      if (!target) {
        setPipelineStep(isSupabaseConfigured && selectedFile ? 'uploading' : 'saving');
        const { department, programme } = getAudienceMeta();
        target = await saveUploadedCircular({
          title: title.trim(),
          referenceNumber: referenceNumber.trim(),
          departmentId,
          department,
          programmeId,
          programme,
          targetSemester,
          academicYear,
          targetAudience: targetAudience.trim() || `${programme} · ${targetSemester}`,
          category,
          priority,
          publicationDate,
          effectiveDate,
          file: selectedFile,
          fileName: fileName || `${referenceNumber.trim().replace(/\//g, '_')}.txt`,
          fileType,
          fileHash: fileHash || `manual-${Date.now()}`,
          fileSizeBytes,
          mimeType,
          fileBlobUrl,
          rawText: rawText.trim(),
          supersedesCircularId: supersedesId || undefined,
          changeNote: changeNote.trim() || undefined,
          duplicateWarning: topDuplicate
            ? `${topDuplicate.similarityScore}% match (${topDuplicate.referenceNumber}): ${topDuplicate.reasons.join(' · ')}`
            : undefined,
          initialStatus: 'Processing',
        });
        setPersistedTarget(target);
      }

      setPipelineStep('ai_processing');
      await runCircularAiProcessing({
        circularId: target.circularId,
        versionId: target.versionId,
        title: title.trim(),
        referenceNumber: referenceNumber.trim(),
        category,
        extractedText: rawText.trim(),
      });

      setPipelineStep('done');
      navigate(`/admin/review?circular=${target.circularId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document processing failed.';
      setPipelineStep('error');
      setPipelineError(msg);
      addToast({ type: 'error', title: 'Processing failed', message: msg });
    }
  };

  const handleAnalyzeAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    await executePipeline();
  };

  const handleQueueForManualReview = async () => {
    if (!validateForm()) return;
    setPipelineError('');
    setPipelineStep(isSupabaseConfigured && selectedFile ? 'uploading' : 'saving');
    try {
      let target = persistedTarget;
      if (!target) {
        const { department, programme } = getAudienceMeta();
        const draft = buildLocalDemoDraft({
          title: title.trim(),
          circularNumber: referenceNumber.trim(),
          category,
          rawText: rawText.trim(),
        });
        target = await saveUploadedCircular({
          title: title.trim(),
          referenceNumber: referenceNumber.trim(),
          departmentId,
          department,
          programmeId,
          programme,
          targetSemester,
          academicYear,
          targetAudience: targetAudience.trim() || `${programme} · ${targetSemester}`,
          category,
          priority,
          publicationDate,
          effectiveDate,
          file: selectedFile,
          fileName: fileName || `${referenceNumber.trim().replace(/\//g, '_')}.txt`,
          fileType,
          fileHash: fileHash || `manual-${Date.now()}`,
          fileSizeBytes,
          mimeType,
          fileBlobUrl,
          rawText: rawText.trim(),
          supersedesCircularId: supersedesId || undefined,
          changeNote: changeNote.trim() || undefined,
          duplicateWarning: topDuplicate
            ? `${topDuplicate.similarityScore}% match (${topDuplicate.referenceNumber}): ${topDuplicate.reasons.join(' · ')}`
            : undefined,
          initialStatus: 'Processing',
          analysis: draft,
        });
      }
      navigate(`/admin/processing?circular=${target.circularId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setPipelineStep('error');
      setPipelineError(msg);
      addToast({ type: 'error', title: 'Upload failed', message: msg });
    }
  };

  const globalDeptIds = new Set(
    state.departments
      .filter((d) => d.departmentCode === 'ALL' || d.departmentCode === 'REG')
      .map((d) => d.id)
  );
  const matchingProgrammes = state.programmes.filter(
    (p) =>
      p.departmentId === departmentId ||
      globalDeptIds.has(p.departmentId) ||
      p.programmeCode === 'ALL'
  );

  const isBusy =
    pipelineStep === 'uploading' ||
    pipelineStep === 'saving' ||
    pipelineStep === 'ai_processing';

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          {supersedingTarget
            ? `Upload Revised Version (v${supersedingTarget.currentVersion + 1}.0)`
            : 'Smart Circular Upload & AI Processing'}
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Upload text-based PDF or DOCX circulars to private Storage, detect SHA-256 and metadata/content duplicates, preserve previous versions, and run Gemini AI extraction for administrator verification.
        </p>
      </div>

      {/* Preserved Version Context Banner when Revising */}
      {supersedingTarget && supersedingLatest && (
        <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <History className="w-4 h-4 text-blue-600" />
              <span>
                Revising {supersedingTarget.referenceNumber} · Creating v
                {supersedingTarget.currentVersion + 1}.0
              </span>
            </div>
            <p className="text-slate-600">
              All {supersedingTarget.versions.length} existing version(s) including{' '}
              <span className="font-mono font-medium">{supersedingLatest.versionLabel}</span> (
              {supersedingLatest.fileName}) remain permanently preserved and downloadable.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyPreviousVersionText}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white border border-blue-200 rounded-lg text-slate-800 hover:bg-blue-100/50"
            >
              <Copy className="w-3.5 h-3.5 text-blue-600" />
              <span>Copy {supersedingLatest.versionLabel} Text to Edit</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/admin/compare?circular=${supersedingTarget.id}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Version History</span>
            </button>
          </div>
        </div>
      )}

      {/* Duplicate File Hash & Metadata/Content Similarity Warnings */}
      {duplicateCandidates.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {topDuplicate?.matchType === 'exact_hash' ||
                topDuplicate?.matchType === 'same_circular_hash'
                  ? 'Exact Duplicate File Detected (SHA-256 Checksum Match)'
                  : `Possible Duplicate Circular Detected (${duplicateCandidates.length} match${duplicateCandidates.length > 1 ? 'es' : ''})`}
              </div>
              <p className="text-amber-800 mt-0.5">
                Detected via SHA-256 file hash comparison, circular reference number, metadata overlap, and extracted text similarity.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {duplicateCandidates.slice(0, 3).map((cand) => (
              <div
                key={`${cand.circularId}-${cand.matchType}`}
                className="p-3 bg-white border border-amber-200 rounded-lg flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {cand.referenceNumber}
                    </span>
                    {cand.matchedVersionLabel && (
                      <span className="font-mono text-[11px] text-slate-500">
                        ({cand.matchedVersionLabel})
                      </span>
                    )}
                    <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-100 text-amber-900 tabular-nums">
                      {cand.similarityScore}% match
                    </span>
                  </div>
                  <div className="font-medium text-slate-800">{cand.title}</div>
                  <div className="text-[11px] text-slate-600">{cand.reasons.join(' · ')}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/compare?circular=${cand.circularId}`)}
                    className="px-2.5 py-1.5 text-[11px] font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    Inspect Existing
                  </button>
                  {cand.matchType !== 'same_circular_hash' && (
                    <button
                      type="button"
                      onClick={() => setSupersedesId(cand.circularId)}
                      className="px-2.5 py-1.5 text-[11px] font-medium bg-amber-100 border border-amber-300 rounded-lg text-amber-900 hover:bg-amber-200"
                    >
                      Upload as New Version
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload & Processing Pipeline Status Banner */}
      {pipelineStep !== 'idle' && (
        <div
          className={`p-4 rounded-xl border text-xs space-y-2.5 ${
            pipelineStep === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50/70 border-blue-200 text-slate-800'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              {pipelineStep === 'error' ? (
                <ShieldAlert className="w-4 h-4 text-rose-600" />
              ) : pipelineStep === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
              )}
              <span>
                {pipelineStep === 'uploading'
                  ? 'Uploading original file to private Supabase Storage...'
                  : pipelineStep === 'saving'
                  ? 'Saving circular record and version snapshot to PostgreSQL...'
                  : pipelineStep === 'ai_processing'
                  ? isSupabaseConfigured
                    ? 'Calling secure Supabase Edge Function (process-circular) & Gemini...'
                    : 'Analyzing extracted text via server Gemini endpoint...'
                  : pipelineStep === 'done'
                  ? 'Processing complete — ready for human verification'
                  : persistedTarget
                  ? 'Document preserved — AI processing encountered an error'
                  : 'Upload failed before saving'}
              </span>
            </div>

            {persistedTarget?.storagePath && (
              <span className="font-mono text-[11px] text-slate-600">
                Bucket: circular-documents/{persistedTarget.storagePath}
              </span>
            )}
          </div>

          {pipelineError && <p className="text-rose-800 leading-relaxed">{pipelineError}</p>}

          {pipelineStep === 'error' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => executePipeline(persistedTarget || undefined)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{persistedTarget ? 'Retry AI Processing' : 'Retry Upload & Processing'}</span>
              </button>

              {persistedTarget && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/admin/processing?circular=${persistedTarget.circularId}`)
                    }
                    className="px-3 py-1.5 font-medium bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                  >
                    View in Processing Queue
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/review?circular=${persistedTarget.circularId}`)}
                    className="px-3 py-1.5 font-medium bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                  >
                    Verify &amp; Edit Manually
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <form
        onSubmit={handleAnalyzeAndSave}
        noValidate
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Upload Mode</label>
            <select
              value={supersedesId}
              onChange={(e) => {
                setSupersedesId(e.target.value);
                setRawText('');
                setSelectedFile(undefined);
                setFileName('');
                setFileHash('');
                setFileBlobUrl(undefined);
              }}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="">New Official Circular (v1.0)</option>
              {state.circulars.map((c) => (
                <option key={c.id} value={c.id}>
                  New Version of {c.referenceNumber} (v{c.currentVersion}.0 → v{c.currentVersion + 1}.0)
                </option>
              ))}
            </select>
          </div>

          {supersedesId && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Revision Change Note <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                disabled={isBusy}
                placeholder="e.g., Extended registration deadline and updated lab room"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
              {errors.changeNote && (
                <p className="text-[11px] text-rose-600 mt-1">{errors.changeNote}</p>
              )}
            </div>
          )}
        </div>

        {/* File Picker (Text-based PDF & DOCX) */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700">
              Circular Document (.pdf or .docx)
            </label>
            <button
              type="button"
              onClick={loadSample}
              disabled={isBusy}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load sample circular text</span>
            </button>
          </div>

          <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl bg-slate-50/70 hover:bg-blue-50/30 cursor-pointer transition-colors">
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
              disabled={isBusy}
              className="sr-only"
            />
            {parsingFile ? (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Extracting selectable text &amp; computing SHA-256 checksum...</span>
              </div>
            ) : fileName ? (
              <div className="flex items-center gap-3 text-xs">
                <FileText className="w-5 h-5 text-blue-600" />
                <div>
                  <div className="font-semibold text-slate-900">
                    {fileName} ({fileType} · {pageCount} page{pageCount > 1 ? 's' : ''})
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {countMeaningfulChars(rawText)} chars extracted · SHA-256: {fileHash.slice(0, 16)}... · Click to replace
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1.5" />
                <p className="text-xs font-medium text-slate-800">
                  {supersedesId
                    ? 'Click to upload the revised PDF or DOCX file'
                    : 'Click to upload a text-based PDF or DOCX circular'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Max 10 MB · Stored immutably in private Supabase Storage · Scanned/image-only PDFs without selectable text are rejected
                </p>
              </div>
            )}
          </label>
          {errors.file && <p className="text-[11px] text-rose-600 mt-1">{errors.file}</p>}
        </div>

        {/* Title & Number */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Circular Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={isBusy}
              placeholder="e.g., Autumn 2026 Practical Exam Reschedule"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
            {errors.title && <p className="text-[11px] text-rose-600 mt-1">{errors.title}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Circular Number <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
            />
            {errors.referenceNumber && (
              <p className="text-[11px] text-rose-600 mt-1">{errors.referenceNumber}</p>
            )}
          </div>
        </div>

        {/* Audience & Classification */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                const firstProg = state.programmes.find(
                  (p) =>
                    p.departmentId === e.target.value ||
                    globalDeptIds.has(p.departmentId) ||
                    p.programmeCode === 'ALL'
                );
                if (firstProg) setProgrammeId(firstProg.id);
              }}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.departmentName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Programme</label>
            <select
              value={programmeId}
              onChange={(e) => setProgrammeId(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              {matchingProgrammes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.programmeName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
            <select
              value={targetSemester}
              onChange={(e) => setTargetSemester(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              <option value="All Semesters">All Semesters</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={`Semester ${n}`}>
                  Semester {n}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
            >
              <option value="2026-27">2026-27</option>
              <option value="2025-26">2025-26</option>
              <option value="2027-28">2027-28</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              disabled={isBusy}
              placeholder="e.g., B.Tech CSE Semester 6 students"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CircularCategory)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            >
              <option value="Examination">Examination</option>
              <option value="Academic">Academic</option>
              <option value="Fee & Scholarship">Fee &amp; Scholarship</option>
              <option value="Research & Labs">Research &amp; Labs</option>
              <option value="Hostel & Campus">Hostel &amp; Campus</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Publication Date</label>
            <input
              type="date"
              value={publicationDate}
              onChange={(e) => setPublicationDate(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs tabular-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Effective Date</label>
            <input
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              disabled={isBusy}
              className="w-full px-3 py-2 text-xs tabular-nums border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Extracted Circular Text (Sent to AI Edge Function; original document stays preserved)
          </label>
          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            disabled={isBusy}
            placeholder="Upload a text-based PDF or DOCX above or paste extracted text..."
            className="w-full px-3 py-2 text-xs font-mono leading-relaxed border border-slate-200 rounded-lg"
          />
          {errors.rawText && <p className="text-[11px] text-rose-600 mt-1">{errors.rawText}</p>}
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            {isSupabaseConfigured
              ? 'Preserves previous versions & original files immutably in circular-documents; never auto-publishes.'
              : backendStatus.geminiConfigured
              ? 'Local preview: sends extracted text to server Gemini endpoint for review.'
              : 'GEMINI_API_KEY not set — save to Processing Queue for manual review.'}
          </span>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleQueueForManualReview}
              disabled={isBusy || parsingFile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Save to Processing Queue</span>
            </button>

            <button
              type="submit"
              disabled={isBusy || parsingFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60 whitespace-nowrap"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isBusy
                  ? 'Processing Circular...'
                  : supersedesId
                  ? 'Save Revised Version & Run AI Review'
                  : 'Upload, Extract & Run AI Review'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
