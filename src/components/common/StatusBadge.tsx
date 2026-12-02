import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  XCircle,
} from 'lucide-react';

interface StatusLabelProps {
  status: string;
  showIcon?: boolean;
}

const STATUS_STYLE_MAP: Record<
  string,
  { color: string; bg: string; border: string; icon: React.ReactNode }
> = {
  Published: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50/70',
    border: 'border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
  },
  Approved: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50/70',
    border: 'border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
  },
  Completed: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50/70',
    border: 'border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
  },
  Resolved: {
    color: 'text-emerald-700',
    bg: 'bg-emerald-50/70',
    border: 'border-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />,
  },
  Confirmed: {
    color: 'text-rose-700',
    bg: 'bg-rose-50/80',
    border: 'border-rose-200',
    icon: <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
  },
  'Pending Review': {
    color: 'text-amber-700',
    bg: 'bg-amber-50/80',
    border: 'border-amber-200',
    icon: <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  },
  Pending: {
    color: 'text-amber-700',
    bg: 'bg-amber-50/80',
    border: 'border-amber-200',
    icon: <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  },
  Processing: {
    color: 'text-blue-700',
    bg: 'bg-blue-50/80',
    border: 'border-blue-200',
    icon: <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
  },
  Replied: {
    color: 'text-blue-700',
    bg: 'bg-blue-50/80',
    border: 'border-blue-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />,
  },
  Open: {
    color: 'text-amber-700',
    bg: 'bg-amber-50/80',
    border: 'border-amber-200',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  },
  Rejected: {
    color: 'text-rose-700',
    bg: 'bg-rose-50/80',
    border: 'border-rose-200',
    icon: <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
  },
  High: {
    color: 'text-rose-700',
    bg: 'bg-rose-50/80',
    border: 'border-rose-200',
    icon: <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
  },
  Urgent: {
    color: 'text-rose-700',
    bg: 'bg-rose-50/80',
    border: 'border-rose-200',
    icon: <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />,
  },
  Medium: {
    color: 'text-amber-700',
    bg: 'bg-amber-50/80',
    border: 'border-amber-200',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />,
  },
  Draft: {
    color: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  },
  Archived: {
    color: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  },
  Dismissed: {
    color: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  },
  Standard: {
    color: 'text-slate-700',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  },
  Low: {
    color: 'text-slate-600',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  },
};

export const StatusBadge: React.FC<StatusLabelProps> = ({ status, showIcon = true }) => {
  const style = STATUS_STYLE_MAP[status] || {
    color: 'text-slate-700',
    bg: 'bg-slate-100',
    border: 'border-slate-200',
    icon: <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border ${style.bg} ${style.color} ${style.border} whitespace-nowrap shrink-0`}
    >
      {showIcon && style.icon}
      <span>{status}</span>
    </span>
  );
};
