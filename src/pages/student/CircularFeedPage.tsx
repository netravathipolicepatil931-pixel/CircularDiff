import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  FileText,
  GitCompare,
  Search,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { getLatestVersion, useApp } from '../../context/AppContext';
import {
  extractSearchSnippet,
  filterRelevantCircularsForStudent,
} from '../../services/circularService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { searchPublishedCircularsInDb } from '../../services/supabaseDataService';
import { CircularCategory } from '../../types';
import { formatDate } from '../../utils/dateUtils';

export const CircularFeedPage: React.FC = () => {
  const { state, currentUser, navigate, toggleBookmark, markCircularRead } = useApp();

  const [search, setSearch] = useState('');
  const [dbSearchIds, setDbSearchIds] = useState<Set<string> | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CircularCategory>('ALL');
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'relevance'>('newest');
  const [scopeMode, setScopeMode] = useState<'personalized' | 'all'>('personalized');

  useEffect(() => {
    const q = search.trim();
    if (!isSupabaseConfigured || q.length < 2) {
      setDbSearchIds(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchPublishedCircularsInDb(q)
        .then((ids) => {
          if (!cancelled && ids) {
            setDbSearchIds(new Set(ids));
          }
        })
        .catch(() => undefined);
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  const baseList = useMemo(() => {
    if (scopeMode === 'personalized') {
      return filterRelevantCircularsForStudent(
        state.circulars,
        currentUser,
        state.departments,
        state.programmes
      );
    }
    return state.circulars.filter((c) => c.status === 'Published');
  }, [currentUser, scopeMode, state.circulars, state.departments, state.programmes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = baseList.filter((cir) => {
      if (categoryFilter !== 'ALL' && cir.category !== categoryFilter) return false;
      if (dateFrom && cir.publicationDate < dateFrom) return false;
      const isRead = state.readCircularIds.includes(cir.id);
      if (readFilter === 'READ' && !isRead) return false;
      if (readFilter === 'UNREAD' && isRead) return false;

      const latest = getLatestVersion(cir);
      const clausesMatch = latest.clauses.some(
        (cl) => cl.heading.toLowerCase().includes(q) || cl.text.toLowerCase().includes(q)
      );
      return (
        !q ||
        Boolean(dbSearchIds?.has(cir.id)) ||
        cir.title.toLowerCase().includes(q) ||
        cir.referenceNumber.toLowerCase().includes(q) ||
        latest.rawDocumentText.toLowerCase().includes(q) ||
        latest.shortSummary.toLowerCase().includes(q) ||
        latest.aiSummary.toLowerCase().includes(q) ||
        latest.studentExplanation.toLowerCase().includes(q) ||
        clausesMatch
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'relevance') {
        const aExact = a.departmentId === currentUser?.departmentId ? 1 : 0;
        const bExact = b.departmentId === currentUser?.departmentId ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const priRank = { Urgent: 3, High: 2, Standard: 1 };
        if (priRank[a.priority] !== priRank[b.priority]) {
          return priRank[b.priority] - priRank[a.priority];
        }
      }
      return b.publicationDate.localeCompare(a.publicationDate);
    });
  }, [
    baseList,
    categoryFilter,
    currentUser?.departmentId,
    dateFrom,
    dbSearchIds,
    readFilter,
    search,
    sortBy,
    state.readCircularIds,
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Personalized Circular Feed
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Tailored for {currentUser?.department} · {currentUser?.programme} · {currentUser?.semester}
            {currentUser?.academicYear ? ` · ${currentUser.academicYear}` : ''}.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setScopeMode('personalized')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              scopeMode === 'personalized'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            My Audience
          </button>
          <button
            type="button"
            onClick={() => setScopeMode('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              scopeMode === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Published
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles, circular numbers, or full text..."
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
          value={readFilter}
          onChange={(e) => setReadFilter(e.target.value as 'ALL' | 'UNREAD' | 'READ')}
          aria-label="Filter by read status"
          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          <option value="UNREAD">Unread Only</option>
          <option value="READ">Read Only</option>
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Published after date"
          className="px-3 py-1.5 text-xs tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        />

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'relevance')}
          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="newest">Sort: Newest First</option>
          <option value="relevance">Sort: Department Relevance</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No circulars match your filters"
          description="Try broadening your search, date filter, or switching to All Published circulars."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearch('');
            setCategoryFilter('ALL');
            setReadFilter('ALL');
            setDateFrom('');
          }}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((cir) => {
            const latest = getLatestVersion(cir);
            const isBookmarked = state.bookmarks.some((b) => b.circularId === cir.id);
            const isRead = state.readCircularIds.includes(cir.id);
            const matchedSnippet = search.trim() ? extractSearchSnippet(cir, search) : null;

            return (
              <div
                key={cir.id}
                className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-mono text-slate-700">{cir.referenceNumber}</span>
                      <span>·</span>
                      <span>{cir.department}</span>
                      <span>·</span>
                      <span>{cir.category}</span>
                      <span>·</span>
                      <span className="tabular-nums">{formatDate(cir.publicationDate)}</span>
                      <span>·</span>
                      <span>{latest.versionLabel}</span>
                      {!isRead && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-blue-700">Unread</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/student/circulars/${cir.id}`)}
                      className="text-base font-semibold text-slate-900 hover:text-blue-700 text-left block"
                    >
                      {cir.title}
                    </button>
                  </div>
                  <StatusBadge status={cir.priority} />
                </div>

                <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">
                  {latest.studentExplanation}
                </p>

                {matchedSnippet && (
                  <div className="mt-2.5 p-2.5 rounded-lg bg-blue-50/60 border border-blue-200 text-[11px] text-slate-700">
                    <span className="font-semibold text-blue-800 mr-1.5">
                      Match ({matchedSnippet.location}):
                    </span>
                    <span className="italic">“{matchedSnippet.snippet}”</span>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => markCircularRead(cir.id, false, !isRead)}
                      className={`inline-flex items-center gap-1 font-medium ${
                        isRead
                          ? 'text-emerald-700 hover:text-slate-700'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isRead ? 'Read (Mark unread)' : 'Mark as read'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleBookmark(cir.id)}
                      className={`inline-flex items-center gap-1 font-medium ${
                        isBookmarked ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
                      <span>{isBookmarked ? 'Saved' : 'Bookmark'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    {cir.versions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => navigate(`/student/compare?circular=${cir.id}`)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                        <span>Compare versions</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(`/student/circulars/${cir.id}`)}
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-800"
                    >
                      <span>Open circular</span>
                      <ArrowRight className="w-3.5 h-3.5" />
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
