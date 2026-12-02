import React from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { ROLE_HOME_ROUTE } from '../hooks/useRouter';
import { UserRole } from '../types';
import { useApp } from '../context/AppContext';

export const UnauthorizedPage: React.FC<{ requiredRole: UserRole }> = ({ requiredRole }) => {
  const { currentUser, navigate, logout } = useApp();

  const homeRoute = currentUser ? ROLE_HOME_ROUTE[currentUser.role] : '/login';
  const currentLabel = currentUser?.role === UserRole.ADMIN ? 'Admin' : 'Student';
  const requiredLabel = requiredRole === UserRole.ADMIN ? 'Admin' : 'Student';

  return (
    <div className="max-w-lg mx-auto py-16">
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-5 h-5" />
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-mono text-rose-700 font-semibold">403 · Unauthorized</div>
          <h2 className="text-lg font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Your account is signed in with the <span className="font-semibold">{currentLabel}</span> role,
            which does not have permission to view <span className="font-semibold">{requiredLabel}</span> routes.
          </p>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(homeRoute)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Go to {currentLabel} Dashboard</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            Switch Account
          </button>
        </div>
      </div>
    </div>
  );
};
