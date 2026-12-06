import React from 'react';
import { Mail, X } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';
import StatusBadge from './StatusBadge';

export default function EmailPreviewModal({ email, onClose }) {
  if (!email) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between px-6 py-4 bg-slate-900 text-white rounded-t-2xl">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-blue-600/30 text-blue-300 mt-0.5">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-blue-300">{email.email_id}</span>
                <StatusBadge status={email.alert_type} />
              </div>
              <h3 className="text-base font-bold mt-1">{email.subject}</h3>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="text-slate-400 block">From</span>
              <span className="font-semibold text-slate-900">
                {email.from_name || 'OpsPilot AI'} &lt;{email.from_email || 'manager@alloinnoware.com'}&gt;
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">To</span>
              <span className="font-semibold text-slate-900">{(email.to || []).join(', ')}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Dispatched At</span>
              <span className="font-medium text-slate-700">{formatDateTime(email.sent_at)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Delivery Status</span>
              <span className="font-medium text-emerald-700">
                {email.delivery_status || 'Dispatched'}
              </span>
            </div>
          </div>

          {email.html_preview ? (
            <div
              className="rounded-xl border border-slate-200 p-4 bg-slate-50/50"
              dangerouslySetInnerHTML={{ __html: email.html_preview }}
            />
          ) : (
            <div className="p-4 rounded-xl border border-slate-200 text-sm text-slate-700 space-y-2">
              <p>
                <strong>Task:</strong> {email.body?.task_name} ({email.body?.cycle_id})
              </p>
              <p>
                <strong>Due Date:</strong> {email.body?.due_date}
              </p>
              <p>
                <strong>Delay:</strong> {email.body?.delay_duration}
              </p>
              <p>{email.body?.required_next_action}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
