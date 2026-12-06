import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import DemoControlBar from '../components/DemoControlBar';
import EmailPreviewModal from '../components/EmailPreviewModal';
import KpiCard from '../components/KpiCard';
import ManagerNudgeModal from '../components/ManagerNudgeModal';
import ProofPreviewModal from '../components/ProofPreviewModal';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

const TABS = [
  { id: 'overview', label: 'Team Overview', icon: Users },
  { id: 'tasks', label: 'Task & Cycle Monitor', icon: ClipboardList },
  { id: 'emails', label: 'Email Dispatch Center', icon: Mail },
  { id: 'proofs', label: 'Proof Verification Log', icon: FileCheck2 },
];

export default function ManagerDashboardPage() {
  const { data, loading, error, refresh } = usePollingData(() => api.getManagerDashboard(), []);
  const [activeTab, setActiveTab] = useState('overview');
  const [statusFilter, setStatusFilter] = useState('All');
  const [employeeFilter, setEmployeeFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [dailyReport, setDailyReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [nudgeCycle, setNudgeCycle] = useState(null);
  const [previewEmail, setPreviewEmail] = useState(null);
  const [previewProof, setPreviewProof] = useState(null);
  const [toast, setToast] = useState('');

  const handleGenerateReport = async () => {
    setReportLoading(true);
    try {
      const rep = await api.getDailyReport();
      setDailyReport(rep);
    } finally {
      setReportLoading(false);
    }
  };

  const cycles = data?.tasks_and_cycles || [];
  const filteredCycles = useMemo(() => {
    return cycles.filter((c) => {
      if (statusFilter !== 'All' && c['Status'] !== statusFilter) return false;
      if (employeeFilter !== 'All' && c['Assigned Employee'] !== employeeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${c['Cycle ID']} ${c['Task Name']} ${c['Assigned Employee']} ${c['Ticket ID'] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cycles, statusFilter, employeeFilter, searchQuery]);

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading Manager Portal...</div>;
  }
  if (error) {
    return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;
  }

  const kpis = data?.kpis || {};
  const empSummary = data?.employee_summary || [];
  const alerts = data?.manager_alerts || [];
  const emails = data?.email_outbox || [];
  const completions = data?.completion_log || [];

  const employeeMailsCount = emails.filter(
    (e) => e.alert_type === 'EMPLOYEE_OVERDUE_NOTICE' || e.alert_type === 'MANAGER_NUDGE_TO_EMPLOYEE'
  ).length;
  const unackedAlerts = alerts.filter((a) => a['Acknowledgement Status'] === 'Pending').length;

  return (
    <div className="space-y-6">
      {/* Hero Manager Portal Header */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white rounded-2xl p-6 shadow-md border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-[11px] font-bold uppercase tracking-wider">
              Manager Portal
            </span>
            <span className="text-xs text-slate-400">
              Clock: {formatDateTime(data?.current_time)}
            </span>
          </div>
          <h1 className="text-2xl font-bold mt-2 tracking-tight">Operations Manager Command Center</h1>
          <p className="text-sm text-slate-300 mt-0.5">
            Monitor employee deadlines, dispatch missed-deadline warning mails, verify proof submissions, and acknowledge SLA alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={handleGenerateReport}
            disabled={reportLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-md disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {reportLoading ? 'Generating Report...' : 'Generate AI Daily Manager Report'}
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast('')} className="underline font-bold">
            Dismiss
          </button>
        </div>
      )}

      <DemoControlBar onUpdated={refresh} />

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Total Cycles" value={kpis.total_tasks ?? 0} icon={ClipboardList} accent="blue" />
        <KpiCard title="Completed" value={kpis.completed_tasks ?? 0} icon={CheckCircle2} accent="emerald" />
        <KpiCard title="Pending" value={kpis.pending_tasks ?? 0} icon={Clock} accent="amber" />
        <KpiCard title="Overdue" value={kpis.overdue_tasks ?? 0} icon={AlertTriangle} accent="red" />
        <KpiCard title="Team Rate" value={`${kpis.completion_percentage ?? 0}%`} icon={FileText} accent="violet" />
        <KpiCard
          title="Employee Mails"
          value={employeeMailsCount}
          subtitle={`${unackedAlerts} unacked alerts`}
          icon={Mail}
          accent="blue"
        />
      </div>

      {/* AI Daily Manager Report Card */}
      {dailyReport && (
        <div className="bg-white rounded-2xl border border-violet-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-violet-600">
                AI-Generated Daily Manager Report ({dailyReport.summary_engine})
              </span>
              <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                Executive Brief — {dailyReport.metrics.report_date}
              </h2>
            </div>
            <button onClick={() => setDailyReport(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-900">
              Close
            </button>
          </div>
          <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-4 leading-relaxed">
            {dailyReport.executive_summary}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-100">
              <p className="font-bold text-blue-900 mb-1.5">Verified Observations</p>
              <ul className="list-disc ml-4 space-y-1 text-blue-900">
                {dailyReport.ai_observations.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
              <p className="font-bold text-emerald-900 mb-1.5">Recommended Manager Actions</p>
              <ul className="list-disc ml-4 space-y-1 text-emerald-900">
                {dailyReport.suggested_actions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Portal Sub-Navigation Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1 shadow-sm">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.id === 'emails' && emails.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-blue-600 text-white">
                  {emails.length}
                </span>
              )}
              {tab.id === 'tasks' && kpis.overdue_tasks > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-red-600 text-white">
                  {kpis.overdue_tasks}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TEAM OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* SLA Flow Strip */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Automated Missed-Deadline &amp; Escalation Pipeline
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                <p className="font-bold text-blue-900">1. Deadline Missed</p>
                <p className="text-blue-700 mt-0.5">Employee immediately receives warning mail from Manager.</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                <p className="font-bold text-amber-900">2. Manager SLA Alert</p>
                <p className="text-amber-700 mt-0.5">Manager notified after 15m (1m demo) to log corrective action.</p>
              </div>
              <div className="p-3 rounded-xl bg-violet-50 border border-violet-200">
                <p className="font-bold text-violet-900">3. Manager Ack SLA (2h)</p>
                <p className="text-violet-700 mt-0.5">Unacknowledged alerts notify Leadership automatically.</p>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                <p className="font-bold text-red-900">4. Leadership Escalation (4h)</p>
                <p className="text-red-700 mt-0.5">Critical escalation + 24h reminders until completed.</p>
              </div>
            </div>
          </div>

          {/* Employee Accountability Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {empSummary.map((row) => {
              const empCycles = cycles.filter((c) => c['Assigned Employee'] === row['Employee']);
              const openCycle = empCycles.find((c) => c['Status'] === 'Overdue') || empCycles.find((c) => c['Status'] === 'Pending');
              return (
                <div key={row['Employee']} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-slate-900">{row['Employee']}</h3>
                        <p className="text-xs text-slate-400 truncate">{row['Employee Email']}</p>
                      </div>
                      <span className="text-sm font-bold text-blue-700">{row['Completion Percentage']}%</span>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
                      <div
                        className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full"
                        style={{ width: `${row['Completion Percentage']}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2 mt-4 text-center text-xs">
                      <div className="p-2 rounded-lg bg-emerald-50 text-emerald-800">
                        <p className="font-bold text-sm">{row['Completed Tasks']}</p>
                        <p>Done</p>
                      </div>
                      <div className="p-2 rounded-lg bg-amber-50 text-amber-800">
                        <p className="font-bold text-sm">{row['Pending Tasks']}</p>
                        <p>Pending</p>
                      </div>
                      <div className="p-2 rounded-lg bg-red-50 text-red-800">
                        <p className="font-bold text-sm">{row['Overdue Tasks']}</p>
                        <p>Overdue</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500">Esc: {row['Escalation Counts']}</span>
                    {openCycle ? (
                      <button
                        onClick={() => setNudgeCycle(openCycle)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold"
                      >
                        <Send className="w-3 h-3" /> Mail Employee
                      </button>
                    ) : (
                      <span className="text-emerald-600 font-semibold">All Clear</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Manager Alerts Queue */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Manager SLA Alerts Queue ({alerts.length})</h2>
              <Link to="/manager/acknowledge" className="text-xs font-semibold text-blue-600 hover:underline">
                Open Acknowledgement Console →
              </Link>
            </div>
            {alerts.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">No manager SLA alerts triggered yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {alerts.map((a) => (
                  <div key={a['Alert ID']} className="p-4 text-xs flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-800">{a['Alert ID']}</span>
                        <StatusBadge status={a['Acknowledgement Status']} />
                        <StatusBadge status={a['Resolution Status']} />
                      </div>
                      <p className="font-semibold text-slate-900 mt-1">
                        {a['Task Name']} ({a['Cycle ID']}) — {a['Assigned Employee']}
                      </p>
                      <p className="text-slate-500 mt-0.5">Delay: {a['Delay Duration']}</p>
                    </div>
                    <Link
                      to={`/manager/acknowledge?alertId=${a['Alert ID']}`}
                      className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                    >
                      {a['Acknowledgement Status'] === 'Pending' ? 'Acknowledge & Log Action' : 'Inspect'}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TASK & CYCLE MONITOR */}
      {activeTab === 'tasks' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search Cycle ID, Task, Employee, Ticket..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="All">All Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Overdue">Overdue</option>
                <option value="Completed">Completed</option>
              </select>
              <select
                value={employeeFilter}
                onChange={(e) => setEmployeeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="All">All Employees</option>
                {empSummary.map((e) => (
                  <option key={e['Employee']} value={e['Employee']}>
                    {e['Employee']}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">Cycle ID</th>
                  <th className="py-3 px-4">Task &amp; Employee</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">ML Risk</th>
                  <th className="py-3 px-4">Proof / Ticket</th>
                  <th className="py-3 px-4 text-right">Manager Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCycles.map((c) => (
                  <tr key={c['Cycle ID']} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">{c['Cycle ID']}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{c['Task Name']}</p>
                      <p className="text-slate-500">{c['Assigned Employee']} · {c['Frequency']}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <p>{formatDateTime(c['Due Date'])}</p>
                      {c['Overdue Hours'] > 0 && c['Status'] !== 'Completed' && (
                        <span className="text-red-600 font-semibold">{c['Overdue Hours']}h overdue</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={c['Status']} />
                    </td>
                    <td className="py-3 px-4">
                      {c.risk_prediction ? (
                        <div className="flex items-center gap-1">
                          <StatusBadge status={c.risk_prediction.risk_level} />
                          <span className="text-[11px] text-slate-400">
                            {Math.round(c.risk_prediction.risk_probability * 100)}%
                          </span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {c['Ticket ID'] || c['Completion Proof'] || 'Not submitted'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {c['Status'] !== 'Completed' ? (
                        <button
                          onClick={() => setNudgeCycle(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                        >
                          <Send className="w-3 h-3" /> Mail Employee
                        </button>
                      ) : (
                        <button
                          onClick={() => setPreviewProof(c)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold"
                        >
                          <Eye className="w-3 h-3" /> Inspect Proof
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: EMAIL DISPATCH CENTER */}
      {activeTab === 'emails' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Automated &amp; Manager Email Dispatch Center</h2>
              <p className="text-xs text-slate-500">
                Includes automated missed-deadline warning mails sent from Manager to Employee, SLA manager alerts, and Leadership escalations.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500">{emails.length} dispatched</span>
          </div>
          {emails.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">
              No emails dispatched yet. Advance the Demo Clock past a task deadline or click &quot;Mail Employee&quot; on any open cycle.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {emails.map((e) => (
                <div key={e.email_id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-700">{e.email_id}</span>
                      <StatusBadge status={e.alert_type} />
                      <span className="text-slate-400">{formatDateTime(e.sent_at)}</span>
                    </div>
                    <p className="font-bold text-slate-900 mt-1 truncate">{e.subject}</p>
                    <p className="text-slate-500 mt-0.5">
                      <strong>From:</strong> {e.from_email || 'manager@alloinnoware.com'} → <strong>To:</strong>{' '}
                      {(e.to || []).join(', ')}
                    </p>
                  </div>
                  <button
                    onClick={() => setPreviewEmail(e)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" /> Read Email
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PROOF VERIFICATION LOG */}
      {activeTab === 'proofs' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Immutable Completion &amp; AI Proof Verification Log ({completions.length})</h2>
          </div>
          {completions.length === 0 ? (
            <p className="p-6 text-xs text-slate-500">No completions submitted yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <th className="py-3 px-4">Completion ID</th>
                    <th className="py-3 px-4">Cycle</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Ticket / Proof</th>
                    <th className="py-3 px-4">AI Validation</th>
                    <th className="py-3 px-4 text-right">Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {completions.map((cl) => (
                    <tr key={cl['Completion ID']} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">{cl['Completion ID']}</td>
                      <td className="py-3 px-4 font-mono text-blue-700">{cl['Cycle ID']}</td>
                      <td className="py-3 px-4">{cl['Employee Identity']}</td>
                      <td className="py-3 px-4">{cl['Ticket ID'] || cl['Proof URL']}</td>
                      <td className="py-3 px-4 max-w-xs truncate">{cl['AI Validation Result']}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setPreviewProof(cl)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold"
                        >
                          <Eye className="w-3 h-3" /> Inspect Proof
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {nudgeCycle && (
        <ManagerNudgeModal
          cycle={nudgeCycle}
          onClose={() => setNudgeCycle(null)}
          onSent={(res) => {
            setNudgeCycle(null);
            setToast(`Email sent to ${res.email?.to?.join(', ')}: "${res.email?.subject}"`);
            refresh();
          }}
        />
      )}

      {previewEmail && <EmailPreviewModal email={previewEmail} onClose={() => setPreviewEmail(null)} />}
      {previewProof && <ProofPreviewModal item={previewProof} onClose={() => setPreviewProof(null)} />}
    </div>
  );
}
