import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Bookmark,
  CheckCheck,
  Clock,
  FileText,
  GitCompare,
  Search,
  Trash2,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { NotificationType } from '../../types';
import { formatDate, formatRelativeTime } from '../../utils/dateUtils';

const NOTIFICATION_TYPES: Array<'ALL' | NotificationType> = [
  'ALL',
  'New Circular',
  'Revised Circular',
  'Deadline Reminder',
  'Task Reminder',
  'Clarification Response',
];

export const NotificationsBookmarksPage: React.FC = () => {
  const {
    state,
    route,
    navigate,
    markNotificationRead,
    markAllNotificationsRead,
    toggleBookmark,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'notifications' | 'bookmarks'>(
    route.query.tab === 'bookmarks' ? 'bookmarks' : 'notifications'
  );
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'ALL' | NotificationType>('ALL');
  const [bookmarkSearch, setBookmarkSearch] = useState('');

  useEffect(() => {
    if (route.query.tab === 'bookmarks') {
      setActiveTab('bookmarks');
    } else if (route.query.tab === 'notifications') {
      setActiveTab('notifications');
    }
  }, [route.query.tab]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.isRead).length,
    [state.notifications]
  );

  const filteredNotifications = useMemo(() => {
    return state.notifications
      .filter((n) => {
        if (unreadOnly && n.isRead) return false;
        if (typeFilter !== 'ALL' && n.notificationType !== typeFilter) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [state.notifications, typeFilter, unreadOnly]);

  const bookmarkedCirculars = useMemo(() => {
    const q = bookmarkSearch.trim().toLowerCase();
    return state.bookmarks
      .map((bm) => ({
        bookmark: bm,
        circular: state.circulars.find((c) => c.id === bm.circularId && c.status === 'Published'),
      }))
      .filter((item): item is { bookmark: typeof state.bookmarks[number]; circular: NonNullable<typeof item.circular> } => {
        if (!item.circular) return false;
        if (!q) return true;
        return (
          item.circular.title.toLowerCase().includes(q) ||
          item.circular.referenceNumber.toLowerCase().includes(q) ||
          item.circular.category.toLowerCase().includes(q)
        );
      });
  }, [bookmarkSearch, state.bookmarks, state.circulars]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            Notifications & Saved Circulars
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Stay up to date with new circular releases, revised notices, admin replies, and bookmarked circulars.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeTab === 'notifications'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 bg-blue-600 text-white rounded text-[10px] font-mono tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookmarks')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeTab === 'bookmarks'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Saved Bookmarks</span>
            <span className="ml-0.5 text-[10px] font-mono text-slate-500 tabular-nums">
              {bookmarkedCirculars.length}
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setUnreadOnly(false)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    !unreadOnly ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setUnreadOnly(true)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    unreadOnly ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | NotificationType)}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                {NOTIFICATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'ALL' ? 'All Notification Types' : t}
                  </option>
                ))}
              </select>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {filteredNotifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title="No notifications in this view"
              description="New circulars, circular revisions, deadline reminders, and admin replies appear here."
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {filteredNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-4 flex flex-wrap items-start justify-between gap-4 transition-colors ${
                    n.isRead ? 'bg-white' : 'bg-blue-50/35'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span
                        className={`font-semibold ${
                          n.isRead ? 'text-slate-500' : 'text-blue-700'
                        }`}
                      >
                        {n.notificationType}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {formatRelativeTime(n.createdAt)}
                      </span>
                      {!n.isRead && (
                        <>
                          <span>·</span>
                          <span className="text-blue-700 font-medium">Unread</span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                      >
                        Mark read
                      </button>
                    )}
                    {n.relatedCircularId && (
                      <button
                        type="button"
                        onClick={() => {
                          markNotificationRead(n.id);
                          navigate(`/student/circulars/${n.relatedCircularId}`);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                      >
                        <span>Open Circular</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BOOKMARKS */}
      {activeTab === 'bookmarks' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bookmarkSearch}
                onChange={(e) => setBookmarkSearch(e.target.value)}
                placeholder="Search bookmarked circulars..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => navigate('/student/feed')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Browse Circular Feed
            </button>
          </div>

          {bookmarkedCirculars.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="w-5 h-5" />}
              title="No bookmarked circulars"
              description="Bookmark important circulars from the feed or circular detail page for quick reference."
              actionLabel="Explore Circular Feed"
              onAction={() => navigate('/student/feed')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bookmarkedCirculars.map(({ bookmark, circular }) => {
                const latest = getLatestVersion(circular);
                return (
                  <div
                    key={bookmark.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1.5 font-mono">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          <span>{circular.referenceNumber}</span>
                          <span>·</span>
                          <span>{latest.versionLabel}</span>
                        </div>
                        <span className="tabular-nums">Saved {formatDate(bookmark.createdAt)}</span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900">{circular.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {latest.studentExplanation || latest.shortSummary}
                      </p>

                      <div className="text-[11px] text-slate-500">
                        {circular.department} · {circular.category}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => toggleBookmark(circular.id)}
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>

                      <div className="flex items-center gap-2">
                        {circular.versions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => navigate(`/student/compare?circular=${circular.id}`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                          >
                            <GitCompare className="w-3.5 h-3.5" />
                            <span>Compare</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/student/circulars/${circular.id}`)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                        >
                          <span>Read</span>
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
      )}
    </div>
  );
};
