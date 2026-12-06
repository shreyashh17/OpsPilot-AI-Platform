import React from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Clock, ExternalLink, ShieldAlert, Users } from 'lucide-react';
import DemoControlBar from '../components/DemoControlBar';
import KpiCard from '../components/KpiCard';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime } from '../utils/formatters';

export default function LeadershipDashboardPage() {
  const { data, loading, error, refresh } = usePollingData(() => api.getLeadershipEscalations(), []);

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading Leadership Escalation Dashboard...</div>;
  if (error) return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;

  const escalations = data?.escalations || [];
  const empPerf = data?.employee_performance || [];
  const unresolvedCount = data?.unresolved_escalations_count ?? 0;
  const ackBreaches = escalations.filter((e) => e['Alert Type'] === 'MANAGER_ACK_OVERDUE_ESCALATION').length;

  return (
    <div className="space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-red-600">Founder&apos;s Office &amp; Leadership</span>
        <h1 className="text-2xl font-bold text-slate-900 mt-0.5">Leadership Escalation Dashboard</h1>
        <p className="text-sm text-slate-500">
          Critical overdue escalations, manager SLA breaches, alert timelines, and organization-wide accountability.
        </p>
      </div>

      <DemoControlBar onUpdated={refresh} />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="Unresolved Escalations" value={unresolvedCount} icon={AlertOctagon} accent="red" />
        <KpiCard title="Total Escalation Events" value={escalations.length} icon={ShieldAlert} accent="amber" />
        <KpiCard title="Manager Ack SLA Breaches" value={ackBreaches} icon={Clock} accent="red" />
        <KpiCard title="Tracked Employees" value={empPerf.length} icon={Users} accent="blue" />
      </div>

      {/* Escalations Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Leadership Escalation Feed</h2>
          <span className="text-xs text-slate-500">{escalations.length} event(s)</span>
        </div>
        {escalations.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No leadership escalations currently recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">Alert ID</th>
                  <th className="py-3 px-4">Cycle / Task</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Escalation Type</th>
                  <th className="py-3 px-4">Due &amp; Delay</th>
                  <th className="py-3 px-4">Manager Ack</th>
                  <th className="py-3 px-4">Resolution</th>
                  <th className="py-3 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {escalations.map((e) => (
                  <tr key={e['Alert ID']} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-800">{e['Alert ID']}</td>
                    <td className="py-3 px-4">
                      <span className="font-mono text-blue-700 font-semibold">{e['Cycle ID']}</span>
                      <span className="block font-medium text-slate-900">{e['Task Name']}</span>
                    </td>
                    <td className="py-3 px-4 font-medium">{e['Assigned Employee']}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={e['Alert Type']} />
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <span>{formatDateTime(e['Due Date'])}</span>
                      <span className="block text-red-600 font-semibold">{e['Delay Duration']}</span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={e['Manager Ack Status']} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={e['Resolution Status']} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/leadership/escalations/${e['Cycle ID']}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-700"
                      >
                        Inspect <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Organization-wide Employee Performance */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">Organization-Wide Employee Accountability</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Completed</th>
                <th className="py-3 px-4">Pending</th>
                <th className="py-3 px-4">Overdue</th>
                <th className="py-3 px-4">Completion %</th>
                <th className="py-3 px-4">Escalation Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {empPerf.map((row) => (
                <tr key={row['Employee']}>
                  <td className="py-3 px-4 font-semibold">{row['Employee']}</td>
                  <td className="py-3 px-4 text-emerald-600 font-semibold">{row['Completed Tasks']}</td>
                  <td className="py-3 px-4 text-amber-600 font-semibold">{row['Pending Tasks']}</td>
                  <td className="py-3 px-4 text-red-600 font-semibold">{row['Overdue Tasks']}</td>
                  <td className="py-3 px-4 font-semibold">{row['Completion Percentage']}%</td>
                  <td className="py-3 px-4 font-semibold text-red-700">{row['Escalation Counts']}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
