import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Eye,
  Mail,
  RefreshCw,
} from 'lucide-react';
import EmailPreviewModal from '../components/EmailPreviewModal';
import KpiCard from '../components/KpiCard';
import StatusBadge from '../components/StatusBadge';
import TaskCompletionModal from '../components/TaskCompletionModal';
import { useAuth } from '../context/AuthContext';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

export default function EmployeeDashboardPage() {
  const { user } = useAuth();
  const { data, loading, error, refresh } = usePollingData(() => api.getEmployeePortal(), [user?.email]);
  const [activeCycle, setActiveCycle] = useState(null);
  const [previewEmail, setPreviewEmail] = useState(null);
  const [banner, setBanner] = useState('');

  if (loading && !data) {
    return <div className="p-8 text-center text-slate-500 text-sm">Loading Employee Portal...</div>;
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">
        {error}
      </div>
    );
  }

  const summary = data?.summary || {};
  const todaysTasks = data?.todays_tasks || [];
  const upcomingTasks = data?.upcoming_tasks || [];
  const allCycles = data?.all_cycles || [];
  const history = data?.completion_history || [];
  const inbox = data?.employee_inbox || [];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-blue-950 text-white rounded-2xl p-6 shadow-md border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-[11px] font-bold uppercase tracking-wider">
            Employee Workspace
          </span>
          <h1 className="text-2xl font-bold mt-2">Welcome, {user?.name}</h1>
          <p className="text-sm text-slate-300 mt-1">
            Submit completion once here — OpsPilot AI updates your cycle, Completion Log, and next due date automatically.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right text-xs text-slate-300">
            <p className="text-slate-400">Operational Clock</p>
            <p className="font-semibold text-white">{formatDateTime(data?.current_time)}</p>
          </div>
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Urgent Missed-Deadline Alert Banner if Manager Mail Received */}
      {summary.overdue_tasks > 0 && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <span>
              <strong>Action Required:</strong> You have {summary.overdue_tasks} overdue task(s). Check your Manager Warning Mails below and submit proof immediately to stop escalation.
            </span>
          </div>
          {todaysTasks[0] || allCycles.find((c) => c['Status'] === 'Overdue') ? (
            <button
              onClick={() => setActiveCycle(allCycles.find((c) => c['Status'] === 'Overdue'))}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
            >
              Submit Overdue Task Now
            </button>
          ) : null}
        </div>
      )}

      {banner && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
          <span>{banner}</span>
          <button onClick={() => setBanner('')} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Assigned Cycles" value={summary.assigned_tasks ?? 0} icon={ClipboardList} accent="blue" />
        <KpiCard title="Pending Tasks" value={summary.pending_tasks ?? 0} icon={Clock} accent="amber" />
        <KpiCard title="Overdue Tasks" value={summary.overdue_tasks ?? 0} icon={AlertTriangle} accent="red" />
        <KpiCard title="Completed Tasks" value={summary.completed_tasks ?? 0} icon={CheckCircle2} accent="emerald" />
      </div>

      {/* Messages & Missed-Deadline Mails from Manager */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-600" /> Manager Notifications &amp; Missed-Deadline Mails ({inbox.length})
          </h2>
        </div>
        {inbox.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">
            No warning or reminder emails from your Manager. Stay on schedule!
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {inbox.map((mail) => (
              <div key={mail.email_id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={mail.alert_type} />
                    <span className="text-slate-400">{formatDateTime(mail.sent_at)}</span>
                  </div>
                  <p className="font-bold text-slate-900 mt-1">{mail.subject}</p>
                  <p className="text-slate-600 mt-0.5 truncate">
                    From: {mail.from_name || 'Operations Manager'} ({mail.from_email}) — {mail.body?.required_next_action}
                  </p>
                </div>
                <button
                  onClick={() => setPreviewEmail(mail)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> Read Mail
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Today's & Upcoming Highlights */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" /> Today&apos;s Tasks ({todaysTasks.length})
            </h2>
          </div>
          {todaysTasks.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No open tasks due today.</p>
          ) : (
            <div className="space-y-3">
              {todaysTasks.map((c) => (
                <div
                  key={c['Cycle ID']}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-blue-700">{c['Cycle ID']}</span>
                      <StatusBadge status={c['Status']} />
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{c['Task Name']}</p>
                    <p className="text-xs text-slate-500">
                      Due {formatDateTime(c['Due Date'])} · Proof: {c['Proof Type']}
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveCycle(c)}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                  >
                    Submit Completion
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-violet-600" /> Upcoming Open Tasks ({upcomingTasks.length})
          </h2>
          {upcomingTasks.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No upcoming scheduled tasks.</p>
          ) : (
            <div className="space-y-3">
              {upcomingTasks.map((c) => (
                <div
                  key={c['Cycle ID']}
                  className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">{c['Cycle ID']}</span>
                      <StatusBadge status={c['Status']} />
                      {c.risk_prediction && <StatusBadge status={c.risk_prediction.risk_level} />}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{c['Task Name']}</p>
                    <p className="text-xs text-slate-500">
                      Due {formatDateTime(c['Due Date'])} · {c['Frequency']}
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveCycle(c)}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold shrink-0"
                  >
                    Open &amp; Submit
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Assigned Tasks Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">All Assigned Task Cycles</h2>
          <span className="text-xs text-slate-500">{allCycles.length} total cycle(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="py-3 px-4">Cycle ID</th>
                <th className="py-3 px-4">Task Name</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Frequency</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Required Proof</th>
                <th className="py-3 px-4">Delay Risk</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {allCycles.map((c) => (
                <tr key={c['Cycle ID']} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700">
                    <Link to={`/employee/tasks/${c['Cycle ID']}`} className="hover:underline inline-flex items-center gap-1">
                      {c['Cycle ID']} <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {c['Task Name']}
                    {user?.role !== 'employee' && (
                      <span className="block text-xs text-slate-400">{c['Assigned Employee']}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600">{formatDateTime(c['Due Date'])}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{c['Frequency']}</td>
                  <td className="py-3 px-4">
                    <StatusBadge status={c['Status']} />
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{c['Proof Type']}</td>
                  <td className="py-3 px-4">
                    {c.risk_prediction ? (
                      <StatusBadge status={c.risk_prediction.risk_level} />
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {c['Status'] === 'Completed' ? (
                      <span className="text-xs font-semibold text-emerald-700">Recorded</span>
                    ) : (
                      <button
                        onClick={() => setActiveCycle(c)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        Submit Completion
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Completion History */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Immutable Completion History</h2>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-xs text-slate-500">No completions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">Completion ID</th>
                  <th className="py-3 px-4">Cycle ID</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Ticket / Proof</th>
                  <th className="py-3 px-4">AI Validation</th>
                  <th className="py-3 px-4">Final Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {history.map((h) => (
                  <tr key={h['Completion ID']}>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-700">{h['Completion ID']}</td>
                    <td className="py-3 px-4 font-mono text-blue-700">{h['Cycle ID']}</td>
                    <td className="py-3 px-4 text-slate-600">{formatDateTime(h['Completion Timestamp'])}</td>
                    <td className="py-3 px-4 text-slate-700">
                      {h['Ticket ID'] || h['Proof URL']}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">{h['AI Validation Result']}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={h['Final Status'].includes('Completed') ? 'Completed' : h['Final Status']} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {activeCycle && (
        <TaskCompletionModal
          cycle={activeCycle}
          onClose={() => setActiveCycle(null)}
          onCompleted={(res) => {
            setActiveCycle(null);
            setBanner(
              `Completion ${res.completion_record['Completion ID']} recorded for ${res.closed_cycle['Cycle ID']}. ` +
                `Next cycle(s) generated: ${res.next_cycles_generated.map((c) => c['Cycle ID']).join(', ') || 'None'}.`
            );
            refresh();
          }}
        />
      )}

      {previewEmail && <EmailPreviewModal email={previewEmail} onClose={() => setPreviewEmail(null)} />}
    </div>
  );
}
