import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FilePlus2,
  FileText,
  GitCompare,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog, Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useApp } from '../../context/AppContext';
import { Circular, CircularCategory, CircularPriority, CircularStatus } from '../../types';
import { formatDate } from '../../utils/dateUtils';

export const ManageCircularsPage: React.FC = () => {
  const { state, navigate, setCircularStatus, updateCircularMetadata, deleteCircular } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CircularStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CircularCategory>('ALL');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Edit Metadata Modal state
  const [editingCircular, setEditingCircular] = useState<Circular | null>(null);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaRef, setMetaRef] = useState('');
  const [metaCategory, setMetaCategory] = useState<CircularCategory>('Academic');
  const [metaPriority, setMetaPriority] = useState<CircularPriority>('Standard');
  const [metaDeptId, setMetaDeptId] = useState(state.departments[0]?.id || '');
  const [metaProgId, setMetaProgId] = useState(state.programmes[0]?.id || '');
  const [metaSemester, setMetaSemester] = useState('All Semesters');
  const [metaYear, setMetaYear] = useState('2026-27');

  const [metaError, setMetaError] = useState('');

  const openEditMetadata = (cir: Circular) => {
    const fallbackProgId =
      state.programmes.find((p) => p.programmeCode === 'ALL')?.id ||
      state.programmes[0]?.id ||
      '';
    setEditingCircular(cir);
    setMetaTitle(cir.title);
    setMetaRef(cir.referenceNumber);
    setMetaCategory(cir.category);
    setMetaPriority(cir.priority);
    setMetaDeptId(cir.departmentId || state.departments[0]?.id || '');
    setMetaProgId(cir.programmeId || fallbackProgId);
    setMetaSemester(cir.targetSemester);
    setMetaYear(cir.academicYear);
    setMetaError('');
  };

  const handleSaveMetadata = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCircular) return;
    if (metaTitle.trim().length < 3) {
      setMetaError('Circular title must be at least 3 characters.');
      return;
    }
    if (metaRef.trim().length < 2) {
      setMetaError('Circular reference number is required.');
      return;
    }
    setMetaError('');
    updateCircularMetadata(editingCircular.id, {
      title: metaTitle.trim(),
      referenceNumber: metaRef.trim(),
      category: metaCategory,
      priority: metaPriority,
      departmentId: metaDeptId,
      programmeId: metaProgId,
      targetSemester: metaSemester,
      academicYear: metaYear,
    });
    setEditingCircular(null);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.circulars.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      return (
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.referenceNumber.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, search, state.circulars, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">Manage Circulars</h2>
          <p className="text-xs text-slate-500 mt-1">
            Search, filter, edit metadata, inspect duplicate warnings, view version history, or archive circulars.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/admin/upload')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>Upload Circular</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search circular number, title, or department..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | CircularCategory)}
          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="ALL">All Categories</option>
          <option value="Examination">Examination</option>
          <option value="Academic">Academic</option>
          <option value="Fee & Scholarship">Fee &amp; Scholarship</option>
          <option value="Research & Labs">Research &amp; Labs</option>
          <option value="Hostel & Campus">Hostel &amp; Campus</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | CircularStatus)}
          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="Published">Published</option>
          <option value="Pending Review">Pending Review</option>
          <option value="Processing">Processing</option>
          <option value="Draft">Draft</option>
          <option value="Rejected">Rejected</option>
          <option value="Archived">Archived</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No circulars match your filters"
          description="Clear your filters or upload a new PDF or DOCX circular."
          actionLabel="Upload Circular"
          onAction={() => navigate('/admin/upload')}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-3 px-5">Circular &amp; Audience</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Version</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Updated</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.map((cir) => (
                  <tr key={cir.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900">{cir.title}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {cir.referenceNumber} · {cir.department} · {cir.targetSemester}
                      </div>
                      {cir.duplicateWarning && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>Duplicate warning: {cir.duplicateWarning}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">{cir.category}</td>
                    <td className="py-3.5 px-4 font-mono text-slate-700">
                      v{cir.currentVersion}.0 ({cir.versions.length})
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={cir.status} />
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDate(cir.updatedAt)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditMetadata(cir)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                          title="Edit Metadata"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/review?circular=${cir.id}`)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/compare?circular=${cir.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          <GitCompare className="w-3 h-3" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/upload?supersedes=${cir.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Revise</span>
                        </button>
                        {cir.status !== 'Archived' ? (
                          <button
                            type="button"
                            onClick={() => setCircularStatus(cir.id, 'Archived')}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"
                          >
                            Archive
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setCircularStatus(cir.id, 'Published')}
                            className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md"
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteId(cir.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50"
                          aria-label={`Delete ${cir.referenceNumber}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      <Modal
        open={Boolean(editingCircular)}
        onClose={() => setEditingCircular(null)}
        title="Edit Circular Metadata"
        subtitle={editingCircular?.referenceNumber}
      >
        <form onSubmit={handleSaveMetadata} className="space-y-4 text-xs">
          {metaError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
              {metaError}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Circular Title</label>
            <input
              type="text"
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Circular Number</label>
              <input
                type="text"
                value={metaRef}
                onChange={(e) => setMetaRef(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                value={metaYear}
                onChange={(e) => setMetaYear(e.target.value)}
                className="w-full px-3 py-2 tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Category</label>
              <select
                value={metaCategory}
                onChange={(e) => setMetaCategory(e.target.value as CircularCategory)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                <option value="Examination">Examination</option>
                <option value="Academic">Academic</option>
                <option value="Fee & Scholarship">Fee &amp; Scholarship</option>
                <option value="Research & Labs">Research &amp; Labs</option>
                <option value="Hostel & Campus">Hostel &amp; Campus</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={metaPriority}
                onChange={(e) => setMetaPriority(e.target.value as CircularPriority)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                <option value="Standard">Standard</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Department</label>
              <select
                value={metaDeptId}
                onChange={(e) => setMetaDeptId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.departmentCode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Programme</label>
              <select
                value={metaProgId}
                onChange={(e) => setMetaProgId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                {state.programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.programmeName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Semester</label>
              <select
                value={metaSemester}
                onChange={(e) => setMetaSemester(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              >
                <option value="All Semesters">All Semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={`Semester ${n}`}>
                    Semester {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingCircular(null)}
              className="px-3.5 py-2 font-medium text-slate-700 border border-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-2 font-medium text-white bg-slate-900 rounded-lg"
            >
              Save Metadata
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteCircular(deleteId);
        }}
        title="Delete circular"
        description="Are you sure you want to remove this circular and its version history?"
        confirmLabel="Delete Circular"
        destructive
      />
    </div>
  );
};
