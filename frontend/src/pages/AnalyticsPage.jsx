import React, { useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ClipboardList,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  EmployeeCompletionRateChart,
  FrequencyDistributionChart,
  MonthlyTrendsChart,
  OverdueByEmployeeChart,
  PendingVsCompletedChart,
  RiskDistributionChart,
} from '../charts/AnalyticsCharts';
import KpiCard from '../components/KpiCard';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';

export default function AnalyticsPage() {
  const [employee, setEmployee] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const { data, loading, error, refresh } = usePollingData(
    () => api.getAnalytics({ employee, start_date: startDate, end_date: endDate }),
    [employee, startDate, endDate]
  );
  const { data: mlInfo, refresh: refreshMl } = usePollingData(() => api.getMlMetrics(), []);

  // Interactive ML What-If Predictor state
  const [mlInput, setMlInput] = useState({
    employee_id: 'EMP-B',
    task_frequency_days: 7,
    historical_delay_count: 2,
    avg_completion_duration_hours: 6.5,
    previous_overdue_tasks: 1,
    day_of_week: 4,
    remaining_hours_before_deadline: 3.0,
    unresolved_cycle_count: 1,
  });
  const [modelChoice, setModelChoice] = useState('best');
  const [prediction, setPrediction] = useState(null);

  const handlePredict = async (e) => {
    e.preventDefault();
    const res = await api.predictRisk(mlInput, modelChoice);
    setPrediction(res);
  };

  const handleRetrain = async () => {
    await api.trainMlModels();
    refreshMl();
  };

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading Analytics...</div>;
  if (error) return <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-800 text-sm">{error}</div>;

  const kpis = data?.kpis || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Operational Analytics &amp; ML Risk Intelligence</h1>
          <p className="text-sm text-slate-500">
            Live database metrics powered by Recharts and Scikit-learn overdue-risk modeling.
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-sm text-xs">
          <select
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 bg-white"
          >
            <option value="All">All Employees</option>
            <option value="Employee A">Employee A</option>
            <option value="Employee B">Employee B</option>
            <option value="Employee C">Employee C</option>
            <option value="Employee D">Employee D</option>
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
          <button
            onClick={refresh}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Apply
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <KpiCard title="Total Tasks" value={kpis.total_tasks ?? 0} icon={ClipboardList} accent="blue" />
        <KpiCard title="Completed" value={kpis.completed_tasks ?? 0} icon={CheckCircle2} accent="emerald" />
        <KpiCard title="Pending" value={kpis.pending_tasks ?? 0} icon={Clock} accent="amber" />
        <KpiCard title="Overdue" value={kpis.overdue_tasks ?? 0} icon={AlertTriangle} accent="red" />
        <KpiCard title="Completion %" value={`${kpis.completion_percentage ?? 0}%`} icon={TrendingUp} accent="violet" />
        <KpiCard title="Escalated" value={kpis.escalated_tasks ?? 0} icon={ShieldAlert} accent="red" />
      </div>

      {/* 6 Recharts Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <EmployeeCompletionRateChart data={data?.employee_breakdown || []} />
        <PendingVsCompletedChart data={data?.employee_breakdown || []} />
        <OverdueByEmployeeChart data={data?.employee_breakdown || []} />
        <MonthlyTrendsChart data={data?.monthly_trends || []} />
        <FrequencyDistributionChart data={data?.frequency_distribution || []} />
        <RiskDistributionChart data={data?.risk_distribution || []} />
      </div>

      {/* Scikit-learn ML Model Evaluation & Interactive Predictor */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Brain className="w-5 h-5 text-violet-600" /> Scikit-learn Overdue-Risk Prediction Prototype
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mlInfo?.disclaimer || 'Trained on clearly labeled synthetic demonstration dataset.'}
            </p>
          </div>
          <button
            onClick={handleRetrain}
            className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
          >
            Retrain LogReg &amp; RandomForest
          </button>
        </div>

        {mlInfo?.metrics && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-slate-500 font-semibold">Selected Production Prototype</p>
              <p className="text-base font-bold text-slate-900 mt-1">{mlInfo.best_model_name}</p>
              <p className="text-slate-500 mt-0.5">Synthetic Samples: {mlInfo.training_samples}</p>
            </div>
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
              <p className="text-blue-900 font-semibold">Logistic Regression</p>
              <p className="text-base font-bold text-blue-950 mt-1">
                Accuracy: {(mlInfo.metrics.LogisticRegression.accuracy * 100).toFixed(1)}%
              </p>
              <p className="text-blue-800 mt-0.5">Macro F1: {mlInfo.metrics.LogisticRegression.f1_macro}</p>
            </div>
            <div className="p-4 rounded-xl bg-violet-50/70 border border-violet-200">
              <p className="text-violet-900 font-semibold">Random Forest Classifier</p>
              <p className="text-base font-bold text-violet-950 mt-1">
                Accuracy: {(mlInfo.metrics.RandomForestClassifier.accuracy * 100).toFixed(1)}%
              </p>
              <p className="text-violet-800 mt-0.5">Macro F1: {mlInfo.metrics.RandomForestClassifier.f1_macro}</p>
            </div>
          </div>
        )}

        <form onSubmit={handlePredict} className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 border-t border-slate-100 text-xs">
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Employee ID</label>
            <select
              value={mlInput.employee_id}
              onChange={(e) => setMlInput({ ...mlInput, employee_id: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
            >
              <option value="EMP-A">EMP-A</option>
              <option value="EMP-B">EMP-B</option>
              <option value="EMP-C">EMP-C</option>
              <option value="EMP-D">EMP-D</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Freq (Days)</label>
            <input
              type="number"
              value={mlInput.task_frequency_days}
              onChange={(e) => setMlInput({ ...mlInput, task_frequency_days: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Historical Delays</label>
            <input
              type="number"
              value={mlInput.historical_delay_count}
              onChange={(e) => setMlInput({ ...mlInput, historical_delay_count: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Remaining Hours</label>
            <input
              type="number"
              step="0.5"
              value={mlInput.remaining_hours_before_deadline}
              onChange={(e) => setMlInput({ ...mlInput, remaining_hours_before_deadline: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Avg Duration (hrs)</label>
            <input
              type="number"
              step="0.5"
              value={mlInput.avg_completion_duration_hours}
              onChange={(e) => setMlInput({ ...mlInput, avg_completion_duration_hours: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Prev Overdue</label>
            <input
              type="number"
              value={mlInput.previous_overdue_tasks}
              onChange={(e) => setMlInput({ ...mlInput, previous_overdue_tasks: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-600 mb-1">Model</label>
            <select
              value={modelChoice}
              onChange={(e) => setModelChoice(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
            >
              <option value="best">Best Trained</option>
              <option value="random_forest">Random Forest</option>
              <option value="logistic_regression">Logistic Regression</option>
              <option value="rule_based">Rule-Based Fallback</option>
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
            >
              Predict Delay Risk
            </button>
          </div>
        </form>

        {prediction && (
          <div className="p-4 rounded-xl bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">Predicted Risk:</span>
                <StatusBadge status={prediction.risk_level} />
                <span className="text-blue-300">
                  ({Math.round(prediction.risk_probability * 100)}% probability · {prediction.model_used})
                </span>
              </div>
              <p className="text-slate-300 mt-1">{prediction.suggested_preventive_action}</p>
            </div>
            <div className="text-slate-400">
              Low: {Math.round((prediction.probabilities.Low || 0) * 100)}% · Med:{' '}
              {Math.round((prediction.probabilities.Medium || 0) * 100)}% · High:{' '}
              {Math.round((prediction.probabilities.High || 0) * 100)}%
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
