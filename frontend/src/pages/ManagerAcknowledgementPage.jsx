import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, ShieldAlert, UserCheck } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

export default function ManagerAcknowledgementPage() {
  const [searchParams] = useSearchParams();
  const initialAlertId = searchParams.get('alertId') || '';
  const ackToken = searchParams.get('token') || '';

  const { data, loading, error, refresh } = usePollingData(() => api.getManagerDashboard(), []);
  const alerts = data?.manager_alerts || [];

  const [selectedAlertId, setSelectedAlertId] = useState(initialAlertId);
  const [comment, setComment] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [actionStatus, setActionStatus] = useState('Under Review');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!selectedAlertId && alerts.length > 0) {
      setSelectedAlertId(alerts[0]['Alert ID']);
    }
  }, [alerts, selectedAlertId]);

  const selectedAlert = alerts.find((a) => a['Alert ID'] === selectedAlertId) || null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAlertId) return;
    setSubmitting(true);
    setFeedback('');
    setFormError('');
    try {
      const res = await api.acknowledgeAlert(
        {
          alert_id: selectedAlertId,
          comment,
          corrective_action: correctiveAction,
          action_status: actionStatus,
        },
        ackToken
      );
      setFeedback(
        `Alert ${res.alert['Alert ID']} acknowledged by ${res.alert['Acknowledged By']}. ` +
          `Note: Employee task cycle ${res.alert['Cycle ID']} remains open until valid employee completion.`
      );
      setComment('');
      setCorrectiveAction('');
      await refresh();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading alerts...</div>;
  if (error) return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Manager Alert Acknowledgement Console</h1>
        <p className="text-sm text-slate-500">
          Acknowledge SLA alerts, log corrective actions, and mark issues Under Review. Manager acknowledgement never closes the employee&apos;s task.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Manager Alerts ({alerts.length})
            </h2>
          </div>
          {alerts.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No manager alerts currently logged.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
              {alerts.map((a) => (
                <button
                  key={a['Alert ID']}
                  type="button"
                  onClick={() => setSelectedAlertId(a['Alert ID'])}
                  className={`w-full text-left p-4 transition ${
                    selectedAlertId === a['Alert ID'] ? 'bg-blue-50 border-l-4 border-blue-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-800">{a['Alert ID']}</span>
                    <StatusBadge status={a['Acknowledgement Status']} />
                  </div>
                  <p className="text-sm font-semibold text-slate-900 mt-1">{a['Task Name']}</p>
                  <p className="text-xs text-slate-500">
                    {a['Cycle ID']} · {a['Assigned Employee']}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          {!selectedAlert ? (
            <p className="text-sm text-slate-500">Select an alert from the left panel to review or acknowledge.</p>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 font-bold">
                      {selectedAlert['Alert ID']}
                    </span>
                    <StatusBadge status={selectedAlert['Acknowledgement Status']} />
                    <StatusBadge status={selectedAlert['Action Status']} />
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-2">
                    {selectedAlert['Task Name']} ({selectedAlert['Cycle ID']})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Assigned: {selectedAlert['Assigned Employee']} · Delay: {selectedAlert['Delay Duration']} · Alerted:{' '}
                    {formatDateTime(selectedAlert['Alert Timestamp'])}
                  </p>
                </div>
              </div>

              {selectedAlert['Acknowledgement Status'] === 'Acknowledged' && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4" /> Previously Acknowledged by {selectedAlert['Acknowledged By']}
                  </p>
                  <p>Timestamp: {formatDateTime(selectedAlert['Acknowledgement Timestamp'])}</p>
                  <p>Comment: {selectedAlert['Manager Comments']}</p>
                  <p>Corrective Action: {selectedAlert['Corrective Action']}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Manager Comments *</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Document root cause or follow-up conversation with employee..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Corrective Action Plan *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Employee instructed to submit Ticket ID by 19:00 IST"
                    value={correctiveAction}
                    onChange={(e) => setCorrectiveAction(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Action Status</label>
                  <select
                    value={actionStatus}
                    onChange={(e) => setActionStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
                  >
                    <option value="Under Review">Under Review</option>
                    <option value="Action Initiated">Action Initiated</option>
                    <option value="Follow-up Scheduled">Follow-up Scheduled</option>
                  </select>
                </div>

                {feedback && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                    {feedback}
                  </div>
                )}
                {formError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" /> {formError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Recording...' : 'Record Manager Acknowledgement'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
