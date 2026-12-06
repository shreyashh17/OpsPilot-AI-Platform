import React, { useState } from 'react';
import { Clock, Play, RotateCcw, ShieldCheck, Sparkles, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../services/api';

export default function DemoControlBar({ onUpdated }) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [scenariosReport, setScenariosReport] = useState(null);

  const runAction = async (label, fn) => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await fn();
      setStatusMsg(`${label} completed.`);
      if (onUpdated) await onUpdated();
      return res;
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleRunAllScenarios = async () => {
    const res = await runAction('8-Scenario Verification Suite', () => api.runAllScenarios());
    if (res) setScenariosReport(res);
  };

  return (
    <div className="bg-slate-900 text-white rounded-xl p-4 border border-slate-800 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-violet-600/20 text-violet-300 border border-violet-500/30">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold">Demo & Automation Control Console</p>
            <p className="text-xs text-slate-400">
              Fast-forward SLA timers, trigger scheduled monitoring, or run all 8 demonstration test cases.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={busy}
            onClick={() => runAction('Automation Monitoring Cycle', () => api.runAutomation())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" /> Run SLA Check
          </button>
          <button
            disabled={busy}
            onClick={() => runAction('Advance Clock +2m', () => api.advanceClock(2))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium disabled:opacity-50"
          >
            <Clock className="w-3.5 h-3.5 text-amber-400" /> +2 mins
          </button>
          <button
            disabled={busy}
            onClick={() => runAction('Advance Clock +5m', () => api.advanceClock(5))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium disabled:opacity-50"
          >
            <Clock className="w-3.5 h-3.5 text-red-400" /> +5 mins
          </button>
          <button
            disabled={busy}
            onClick={() => runAction('Advance Clock +1 Day', () => api.advanceClock(1440))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium disabled:opacity-50"
          >
            <Clock className="w-3.5 h-3.5 text-violet-400" /> +24 hrs
          </button>
          <button
            disabled={busy}
            onClick={handleRunAllScenarios}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Verify All 8 Scenarios
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setScenariosReport(null);
              runAction('Database Reset', () => api.resetDemo());
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-red-900/50 border border-slate-700 text-xs font-medium text-slate-300 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Seed
          </button>
        </div>
      </div>

      {statusMsg && <p className="mt-2.5 text-xs text-blue-300">{statusMsg}</p>}

      {scenariosReport && (
        <div className="mt-4 pt-4 border-t border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              8 Demonstration Scenarios Verification —{' '}
              <span className={scenariosReport.all_passed ? 'text-emerald-400' : 'text-red-400'}>
                {scenariosReport.all_passed ? 'ALL PASSED' : 'ISSUES DETECTED'}
              </span>
            </span>
            <button
              onClick={() => setScenariosReport(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {scenariosReport.scenarios.map((s) => (
              <div
                key={s.scenario}
                className="flex items-start gap-2 bg-slate-800/70 rounded-lg p-2.5 border border-slate-700/70"
              >
                {s.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="text-xs">
                  <p className="font-semibold text-white">
                    #{s.scenario}: {s.name}
                  </p>
                  <p className="text-slate-400 mt-0.5">{s.details}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
