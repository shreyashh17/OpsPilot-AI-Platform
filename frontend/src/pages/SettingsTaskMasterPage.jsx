import React, { useState } from 'react';
import { Database, Plus, Save, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';

export default function SettingsTaskMasterPage() {
  const { user } = useAuth();
  const { data: tasks, refresh: refreshTasks } = usePollingData(() => api.getTaskMaster(), []);
  const { data: settingsData, refresh: refreshSettings } = usePollingData(() => api.getSettings(), []);
  const { data: sheetsSnap, refresh: refreshSheets } = usePollingData(() => api.getSheetsSnapshot(), []);

  const [newTask, setNewTask] = useState({
    task_name: '',
    description: '',
    assigned_employee: 'Employee A',
    employee_email: 'employee.a@alloinnoware.com',
    frequency: '7-Day',
    interval_days: 7,
    proof_type: 'Ticket ID',
    due_time: '18:00',
    working_days_only: false,
    grace_period_minutes: 15,
    recurrence_mode: 'Completion_Based',
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [activeTab, setActiveTab] = useState('Task_Master');

  const cfg = settingsData?.settings || {};
  const [demoMode, setDemoMode] = useState(null);
  const [mgrDelay, setMgrDelay] = useState('');
  const [ackSla, setAckSla] = useState('');
  const [escSla, setEscSla] = useState('');

  const handleCreateTask = async (e) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      const created = await api.createTaskMaster(newTask);
      setMsg(`Created recurring task ${created['Task ID']} (${created['Task Name']}) and generated Cycle 1.`);
      setNewTask({ ...newTask, task_name: '', description: '' });
      refreshTasks();
      refreshSheets();
    } catch (e1) {
      setErr(e1.message);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const updates = {};
    if (demoMode !== null) updates.DEMO_MODE = demoMode;
    if (mgrDelay !== '') updates.MANAGER_ALERT_DELAY_MINUTES = Number(mgrDelay);
    if (ackSla !== '') updates.MANAGER_ACK_SLA_MINUTES = Number(ackSla);
    if (escSla !== '') updates.LEADERSHIP_ESCALATION_SLA_MINUTES = Number(escSla);
    try {
      await api.updateSettings(updates);
      setMsg('Settings updated successfully.');
      refreshSettings();
    } catch (e1) {
      setErr(e1.message);
    }
  };

  const sheetNames = sheetsSnap ? Object.keys(sheetsSnap) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <SettingsIcon className="w-6 h-6 text-blue-600" /> Settings, Task Master &amp; 7-Sheet Database
        </h1>
        <p className="text-sm text-slate-500">
          Configure recurring task templates, SLA policies, working days/holidays, and inspect all 7 operational sheets.
        </p>
      </div>

      {msg && <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">{msg}</div>}
      {err && <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">{err}</div>}

      {/* Task Master Table + Add Task */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Task_Master Registry ({tasks?.length || 0})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-4">Task ID</th>
                  <th className="py-3 px-4">Task Name</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Frequency</th>
                  <th className="py-3 px-4">Proof</th>
                  <th className="py-3 px-4">Recurrence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(tasks || []).map((t) => (
                  <tr key={t['Task ID']}>
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">{t['Task ID']}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{t['Task Name']}</td>
                    <td className="py-3 px-4">{t['Assigned Employee']}</td>
                    <td className="py-3 px-4">
                      {t['Frequency']} ({t['Interval Days']}d)
                    </td>
                    <td className="py-3 px-4">{t['Proof Type']}</td>
                    <td className="py-3 px-4">{t['Recurrence Mode']}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form onSubmit={handleCreateTask} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-blue-600" /> Add Recurring Task
          </h3>
          <input
            type="text"
            required
            placeholder="Task Name"
            value={newTask.task_name}
            onChange={(e) => setNewTask({ ...newTask, task_name: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <textarea
            rows={2}
            required
            placeholder="Description"
            value={newTask.description}
            onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={newTask.assigned_employee}
              onChange={(e) => {
                const name = e.target.value;
                const emailMap = {
                  'Employee A': 'employee.a@alloinnoware.com',
                  'Employee B': 'employee.b@alloinnoware.com',
                  'Employee C': 'employee.c@alloinnoware.com',
                  'Employee D': 'employee.d@alloinnoware.com',
                };
                setNewTask({ ...newTask, assigned_employee: name, employee_email: emailMap[name] });
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
            >
              <option value="Employee A">Employee A</option>
              <option value="Employee B">Employee B</option>
              <option value="Employee C">Employee C</option>
              <option value="Employee D">Employee D</option>
            </select>
            <input
              type="number"
              min={1}
              value={newTask.interval_days}
              onChange={(e) =>
                setNewTask({
                  ...newTask,
                  interval_days: Number(e.target.value),
                  frequency: `${e.target.value}-Day`,
                })
              }
              className="rounded-lg border border-slate-300 px-2.5 py-2"
              placeholder="Interval Days"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={newTask.proof_type}
              onChange={(e) => setNewTask({ ...newTask, proof_type: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
            >
              <option value="Ticket ID">Ticket ID</option>
              <option value="WhatsApp Proof">WhatsApp Proof</option>
              <option value="Document Proof">Document Proof</option>
            </select>
            <select
              value={newTask.recurrence_mode}
              onChange={(e) => setNewTask({ ...newTask, recurrence_mode: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
            >
              <option value="Completion_Based">Completion_Based</option>
              <option value="Fixed_Calendar">Fixed_Calendar</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={newTask.working_days_only}
              onChange={(e) => setNewTask({ ...newTask, working_days_only: e.target.checked })}
            />
            Working Days Only (skip weekends &amp; holidays)
          </label>
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
          >
            Create Task &amp; Generate Cycle 1
          </button>
        </form>
      </div>

      {/* SLA & System Settings */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">SLA Policy &amp; System Configuration</h2>
          {user?.role !== 'leadership' && (
            <span className="text-xs px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
              Read-only for Manager (Leadership/Admin required to modify)
            </span>
          )}
        </div>
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-500">Demo Mode (Shortened Timers)</p>
            <select
              disabled={user?.role !== 'leadership'}
              value={String(demoMode ?? cfg.DEMO_MODE ?? true)}
              onChange={(e) => setDemoMode(e.target.value === 'true')}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              <option value="true">Enabled (1m / 2m / 4m)</option>
              <option value="false">Disabled (15m / 2h / 4h)</option>
            </select>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-500">Manager Alert Delay (mins)</p>
            <input
              type="number"
              disabled={user?.role !== 'leadership'}
              placeholder={String(cfg.MANAGER_ALERT_DELAY_MINUTES ?? 15)}
              value={mgrDelay}
              onChange={(e) => setMgrDelay(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-500">Manager Ack SLA (mins)</p>
            <input
              type="number"
              disabled={user?.role !== 'leadership'}
              placeholder={String(cfg.MANAGER_ACK_SLA_MINUTES ?? 120)}
              value={ackSla}
              onChange={(e) => setAckSla(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-slate-500">Leadership Escalation SLA (mins)</p>
            <input
              type="number"
              disabled={user?.role !== 'leadership'}
              placeholder={String(cfg.LEADERSHIP_ESCALATION_SLA_MINUTES ?? 240)}
              value={escSla}
              onChange={(e) => setEscSla(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          {user?.role === 'leadership' && (
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
              >
                <Save className="w-3.5 h-3.5" /> Save Global SLA Settings
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Live 7-Sheet Google Sheets Inspector */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-600" /> Live 7-Sheet Database Inspector
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {sheetNames.map((name) => (
              <button
                key={name}
                onClick={() => setActiveTab(name)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  activeTab === name ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="p-4 overflow-x-auto max-h-80 overflow-y-auto">
          <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap">
            {JSON.stringify(sheetsSnap?.[activeTab] ?? {}, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
