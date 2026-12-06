import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import TaskCompletionModal from '../components/TaskCompletionModal';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

export default function EmployeeTaskDetailsPage() {
  const { cycleId } = useParams();
  const { data, loading, error, refresh } = usePollingData(() => api.getCycleDetail(cycleId), [cycleId]);
  const [showModal, setShowModal] = useState(false);

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading task details...</div>;
  if (error) return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;

  const { cycle, task, completions, alerts, risk_prediction: risk } = data;
  const mergedCycle = { ...cycle, ...task };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/employee" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline">
          <ArrowLeft className="w-4 h-4" /> Back to Employee Dashboard
        </Link>
        {cycle['Status'] !== 'Completed' && (
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            <CheckCircle2 className="w-4 h-4" /> Submit Completion
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-semibold">
              {cycle['Cycle ID']}
            </span>
            <h1 className="text-2xl font-bold text-slate-900 mt-2">{task['Task Name']}</h1>
          </div>
          <StatusBadge status={cycle['Status']} />
        </div>
        <p className="text-sm text-slate-600">{task['Description']}</p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-slate-100 text-xs">
          <div>
            <p className="text-slate-400">Assigned Employee</p>
            <p className="font-semibold text-slate-800 mt-0.5">{cycle['Assigned Employee']}</p>
          </div>
          <div>
            <p className="text-slate-400">Due Date</p>
            <p className="font-semibold text-slate-800 mt-0.5">{formatDateTime(cycle['Due Date'])}</p>
          </div>
          <div>
            <p className="text-slate-400">Recurrence Policy</p>
            <p className="font-semibold text-slate-800 mt-0.5">
              {task['Frequency']} ({task['Recurrence Mode']})
            </p>
          </div>
          <div>
            <p className="text-slate-400">Required Proof</p>
            <p className="font-semibold text-slate-800 mt-0.5">{task['Proof Type']}</p>
          </div>
        </div>
      </div>

      {risk && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">ML Overdue-Risk Assessment</h2>
            <StatusBadge status={risk.risk_level} />
          </div>
          <p className="text-xs text-slate-600 mt-2">
            Probability: <strong>{Math.round(risk.risk_probability * 100)}%</strong> · Model: {risk.model_used}
          </p>
          <p className="text-xs text-slate-700 mt-1">
            <strong>Preventive Action:</strong> {risk.suggested_preventive_action}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Completion Records ({completions.length})</h2>
          {completions.length === 0 ? (
            <p className="text-xs text-slate-500">No completion submitted for this cycle yet.</p>
          ) : (
            completions.map((c) => (
              <div key={c['Completion ID']} className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                <p className="font-bold text-emerald-900">{c['Completion ID']}</p>
                <p>Timestamp: {formatDateTime(c['Completion Timestamp'])}</p>
                <p>Proof: {c['Ticket ID'] || c['Proof URL']}</p>
                <p>AI Validation: {c['AI Validation Result']}</p>
              </div>
            ))
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-amber-500" /> SLA Alert History ({alerts.length})
          </h2>
          {alerts.length === 0 ? (
            <p className="text-xs text-slate-500">No SLA alerts triggered for this cycle.</p>
          ) : (
            <div className="space-y-2">
              {alerts.map((a) => (
                <div key={a['Alert ID']} className="p-3 rounded-lg border border-slate-200 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold">{a['Alert Key']}</span>
                    <StatusBadge status={a['Alert Type']} />
                  </div>
                  <p className="text-slate-500 mt-1">Sent: {formatDateTime(a['Alert Timestamp'])}</p>
                  <p className="text-slate-600 mt-0.5">Ack: {a['Acknowledgement Status']}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <TaskCompletionModal
          cycle={mergedCycle}
          onClose={() => setShowModal(false)}
          onCompleted={() => {
            setShowModal(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}
