import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckSquare,
  ClipboardCheck,
  Cpu,
  FileCheck2,
  FilePlus2,
  GitCompare,
  LayoutDashboard,
  MessageSquare,
  Newspaper,
  Sparkles,
  UserCog,
} from 'lucide-react';
import { UserRole } from '../../types';

export type NavBadgeKey =
  | 'pendingReview'
  | 'processingQueue'
  | 'openConflicts'
  | 'openFeedback'
  | 'unreadNotifications';

export interface NavItemConfig {
  label: string;
  path: string;
  icon: React.ReactNode;
  badgeKey?: NavBadgeKey;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'Admin Workspace',
  [UserRole.STUDENT]: 'Student Workspace',
};

export const ROLE_NAV_ITEMS: Record<UserRole, NavItemConfig[]> = {
  [UserRole.ADMIN]: [
    {
      label: 'Admin Dashboard',
      path: '/admin/dashboard',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      label: 'Upload Circular',
      path: '/admin/upload',
      icon: <FilePlus2 className="w-4 h-4" />,
    },
    {
      label: 'AI Processing',
      path: '/admin/processing',
      icon: <Cpu className="w-4 h-4" />,
      badgeKey: 'processingQueue',
    },
    {
      label: 'Review & Publish',
      path: '/admin/review',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badgeKey: 'pendingReview',
    },
    {
      label: 'Manage Circulars',
      path: '/admin/circulars',
      icon: <FileCheck2 className="w-4 h-4" />,
    },
    {
      label: 'Version History',
      path: '/admin/compare',
      icon: <GitCompare className="w-4 h-4" />,
    },
    {
      label: 'Conflict Review',
      path: '/admin/conflicts',
      icon: <AlertTriangle className="w-4 h-4" />,
      badgeKey: 'openConflicts',
    },
    {
      label: 'Analytics & Audit',
      path: '/admin/analytics',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      label: 'Feedback Inbox',
      path: '/admin/feedback',
      icon: <MessageSquare className="w-4 h-4" />,
      badgeKey: 'openFeedback',
    },
  ],

  [UserRole.STUDENT]: [
    {
      label: 'Student Dashboard',
      path: '/student/dashboard',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      label: 'Circular Feed',
      path: '/student/feed',
      icon: <Newspaper className="w-4 h-4" />,
    },
    {
      label: 'Version Comparison',
      path: '/student/compare',
      icon: <GitCompare className="w-4 h-4" />,
    },
    {
      label: 'AI Assistant',
      path: '/student/assistant',
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      label: 'Tasks & Calendar',
      path: '/student/tasks',
      icon: <CheckSquare className="w-4 h-4" />,
    },
    {
      label: 'Notifications & Saved',
      path: '/student/notifications',
      icon: <Bell className="w-4 h-4" />,
      badgeKey: 'unreadNotifications',
    },
    {
      label: 'Profile & Preferences',
      path: '/student/profile',
      icon: <UserCog className="w-4 h-4" />,
    },
  ],
};
