import React from 'react';

interface DashboardWelcomeProps {
  badgeIcon: React.ReactNode;
  badgeText: string;
  title: string;
  subtitle?: string;
  summary?: string;
  actions?: React.ReactNode;
}

/**
 * Compact welcome card displayed at the top of role dashboards.
 */
export const DashboardWelcome: React.FC<DashboardWelcomeProps> = ({
  badgeIcon,
  badgeText,
  title,
  subtitle,
  summary,
  actions,
}) => {
  return (
    <section
      aria-label="Dashboard welcome"
      className="bg-white border border-slate-200 rounded-xl p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-700">
            {badgeIcon}
            <span>{badgeText}</span>
          </div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 leading-relaxed">{subtitle}</p>}
          {summary && (
            <p className="text-xs text-slate-600 font-medium leading-relaxed">{summary}</p>
          )}
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
      </div>
    </section>
  );
};
