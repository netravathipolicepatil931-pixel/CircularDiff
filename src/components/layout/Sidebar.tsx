import React from 'react';
import { GitCompare, LogOut, RotateCcw, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UserRole } from '../../types';
import { NavBadgeKey, ROLE_LABELS, ROLE_NAV_ITEMS } from './navConfig';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { state, currentUser, backendStatus, route, navigate, logout, resetDemoData } =
    useApp();

  if (!currentUser) return null;

  const navItems = ROLE_NAV_ITEMS[currentUser.role];

  const badgeCounts: Record<NavBadgeKey, number> = {
    pendingReview: state.circulars.filter((c) => c.status === 'Pending Review').length,
    processingQueue: state.circulars.filter((c) => c.status === 'Processing').length,
    openConflicts: state.conflicts.filter((c) => c.reviewStatus === 'Pending Review').length,
    openFeedback: state.feedback.filter((f) => f.status === 'Open').length,
    unreadNotifications: state.notifications.filter((n) => !n.isRead).length,
  };

  const handleNavClick = (path: string) => {
    navigate(path);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white border-r border-slate-200 w-60 select-none">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick(navItems[0].path)}
          className="flex items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <GitCompare className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CircularDiff
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Active Role Context */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="text-[11px] font-medium text-slate-500">
          {ROLE_LABELS[currentUser.role]}
        </div>
        <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
          {currentUser.name}
        </div>
        <div className="text-[11px] text-slate-500 truncate">
          {currentUser.role === UserRole.ADMIN
            ? currentUser.department
            : `${currentUser.programme || currentUser.department} · ${currentUser.semester || ''}`}
        </div>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const isActive =
            route.path === item.path ||
            (item.path === '/student/feed' && route.path.startsWith('/student/circulars/'));
          const badge = item.badgeKey ? badgeCounts[item.badgeKey] : 0;

          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNavClick(item.path)}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={isActive ? 'text-blue-300 shrink-0' : 'text-slate-400 shrink-0'}>
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </span>
              {badge > 0 && (
                <span
                  className={`tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                    isActive ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer: Backend readiness + Reset + Sign out */}
      <div className="p-3 border-t border-slate-200 space-y-2">
        <div className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-0.5">
          <div>
            Storage: {backendStatus.supabaseConfigured ? 'Supabase Connected' : 'Local Demo Mode'}
          </div>
          <div>
            AI: {backendStatus.geminiConfigured ? 'Gemini Server Active' : 'Manual / Demo Fallback'}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={resetDemoData}
            title="Restore initial demo dataset"
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
