import React, { useState } from 'react';
import { Mail, Send, ShieldAlert, X } from 'lucide-react';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';
import StatusBadge from './StatusBadge';

export default function ManagerNudgeModal({ cycle, onClose, onSent }) {
  const [urgency, setUrgency] = useState(cycle['Status'] === 'Overdue' ? 'Overdue Warning' : 'Reminder');
  const [subject, setSubject] = useState(
    `[${cycle['Status'] === 'Overdue' ? 'Overdue Warning' : 'Reminder'} — From Manager] ${cycle['Task Name']} (${cycle['Cycle ID']})`
  );
  const [customMessage, setCustomMessage] = useState(
    cycle['Status'] === 'Overdue'
      ? `Hi ${cycle['Assigned Employee']}, you missed the deadline (${formatDateTime(cycle['Due Date'])}) for "${cycle['Task Name']}" (${cycle['Cycle ID']}). Please submit your ${cycle['Proof Type']} in OpsPilot AI immediately to prevent Leadership escalation.`
      : `Hi ${cycle['Assigned Employee']}, friendly reminder to submit your ${cycle['Proof Type']} for "${cycle['Task Name']}" (${cycle['Cycle ID']}) before ${formatDateTime(cycle['Due Date'])}.`
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const res = await api.nudgeEmployee({
        cycle_id: cycle['Cycle ID'],
        urgency,
        subject,
        custom_message: customMessage,
      });
      if (onSent) onSent(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-600/30 text-blue-300">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold">Send Manager Email to Employee</h3>
              <p className="text-xs text-slate-300">
                To: {cycle['Assigned Employee']} ({cycle['Employee Email']})
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="font-mono font-bold text-blue-700">{cycle['Cycle ID']}</span> ·{' '}
              <span className="font-semibold text-slate-900">{cycle['Task Name']}</span>
            </div>
            <StatusBadge status={cycle['Status']} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Notice Type
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Reminder">Reminder</option>
                <option value="Overdue Warning">Overdue Warning</option>
                <option value="Final Escalation Notice">Final Escalation Notice</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Recipient Email
              </label>
              <input
                type="text"
                disabled
                value={cycle['Employee Email'] || ''}
                className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Email Subject
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Message Body
            </label>
            <textarea
              rows={4}
              required
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">
              <ShieldAlert className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Sending...' : 'Send Mail to Employee'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
