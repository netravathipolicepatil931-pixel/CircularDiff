import React from 'react';
import { Menu, Plus, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UserRole } from '../../types';
import { ROLE_LABELS, ROLE_NAV_ITEMS } from './navConfig';

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileMenu }) => {
  const { currentUser, route, navigate } = useApp();

  if (!currentUser) return null;

  const navItems = ROLE_NAV_ITEMS[currentUser.role];
  const matchedNav = navItems.find((item) => route.path === item.path);
  const pageTitle = route.path.startsWith('/student/circulars/')
    ? 'Circular Details'
    : matchedNav?.label || 'Workspace';

  const primaryAction =
    currentUser.role === UserRole.ADMIN
      ? {
          label: 'Upload Circular',
          icon: <Plus className="w-3.5 h-3.5" />,
          onClick: () => navigate('/admin/upload'),
        }
      : {
          label: 'Ask AI Assistant',
          icon: <Sparkles className="w-3.5 h-3.5" />,
          onClick: () => navigate('/student/assistant'),
        };

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="text-slate-500 hidden sm:inline truncate">
            {ROLE_LABELS[currentUser.role]}
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="text-sm font-semibold text-slate-900 truncate">{pageTitle}</h1>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={primaryAction.onClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {primaryAction.icon}
          <span>{primaryAction.label}</span>
        </button>
      </div>
    </header>
  );
};
