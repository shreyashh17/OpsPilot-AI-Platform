import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, ShieldAlert } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

export default function EscalationDetailsPage() {
  const { cycleId } = useParams();
  const { data, loading, error } = usePollingData(() => api.getCycleDetail(cycleId), [cycleId]);

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading escalation audit trail...</div>;
  if (error) return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;

  const { cycle, task, alerts, completions } = data;

  return (
    <div className="space-y-6">
      <Link to="/leadership" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Back to Leadership Escalation Dashboard
      </Link>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-red-50 text-red-700 font-bold border border-red-200">
              {cycle['Cycle ID']}
            </span>
            <h1 className="text-2xl font-bold text-slate-900 mt-2">{task['Task Name']}</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Assigned Employee: {cycle['Assigned Employee']} · Due: {formatDateTime(cycle['Due Date'])}
            </p>
          </div>
          <StatusBadge status={cycle['Status']} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5 pt-4 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-400">Overdue Hours</p>
            <p className="text-base font-bold text-red-600 mt-0.5">{cycle['Overdue Hours']} hrs</p>
          </div>
          <div>
            <p className="text-slate-400">Submitted Ticket / Proof</p>
            <p className="font-semibold text-slate-800 mt-0.5">
              {cycle['Ticket ID'] || cycle['Completion Proof'] || 'None submitted yet'}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Completion Records</p>
            <p className="font-semibold text-slate-800 mt-0.5">{completions.length} record(s)</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-red-600" /> Full Alert &amp; Escalation Timeline ({alerts.length})
        </h2>
        {alerts.length === 0 ? (
          <p className="text-xs text-slate-500">No alert events recorded for this cycle.</p>
        ) : (
          <div className="space-y-3">
            {alerts.map((a) => (
              <div key={a['Alert ID']} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-800">{a['Alert ID']}</span>
                    <span className="font-mono text-slate-500">{a['Alert Key']}</span>
                    <StatusBadge status={a['Alert Type']} />
                  </div>
                  <StatusBadge status={a['Resolution Status']} />
                </div>
                <p className="text-slate-600 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Sent: {formatDateTime(a['Alert Timestamp'])} · Recipients:{' '}
                  {a['Recipient Emails']}
                </p>
                {a['Acknowledgement Status'] !== 'N/A' && (
                  <p className="text-slate-700">
                    Manager Ack: <strong>{a['Acknowledgement Status']}</strong>{' '}
                    {a['Acknowledged By'] ? `by ${a['Acknowledged By']}` : ''}
                  </p>
                )}
                {a['Manager Comments'] && <p className="text-slate-700">Comments: {a['Manager Comments']}</p>}
                {a['Corrective Action'] && (
                  <p className="text-slate-700">Corrective Action: {a['Corrective Action']}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
