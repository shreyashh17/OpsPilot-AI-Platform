import React from 'react';

const STYLES = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Valid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Acknowledged: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Low: 'bg-emerald-50 text-emerald-700 border-emerald-200',

  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  'Needs Human Review': 'bg-amber-50 text-amber-700 border-amber-200',
  'Under Review': 'bg-amber-50 text-amber-700 border-amber-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  'Pending Submission': 'bg-slate-100 text-slate-600 border-slate-200',

  Overdue: 'bg-red-50 text-red-700 border-red-200',
  Invalid: 'bg-red-50 text-red-700 border-red-200',
  High: 'bg-red-50 text-red-700 border-red-200',
  Unresolved: 'bg-red-50 text-red-700 border-red-200',
  LEADERSHIP_ESCALATION: 'bg-red-100 text-red-800 border-red-300',
  MANAGER_ACK_OVERDUE_ESCALATION: 'bg-red-100 text-red-800 border-red-300',
  MANAGER_FIRST_ALERT: 'bg-amber-50 text-amber-700 border-amber-200',
  CONSOLIDATED_REMINDER: 'bg-violet-50 text-violet-700 border-violet-200',
  EMPLOYEE_OVERDUE_NOTICE: 'bg-red-50 text-red-700 border-red-200',
  MANAGER_NUDGE_TO_EMPLOYEE: 'bg-blue-50 text-blue-700 border-blue-200',
};

export default function StatusBadge({ status, className = '' }) {
  const style = STYLES[status] || 'bg-blue-50 text-blue-700 border-blue-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${style} ${className}`}
    >
      {status || 'Unknown'}
    </span>
  );
}
