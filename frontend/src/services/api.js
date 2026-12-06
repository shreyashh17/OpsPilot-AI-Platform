const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

function getAuthToken() {
  return localStorage.getItem('opspilot_token') || '';
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    ...(options.isForm ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    const detail = data?.detail;
    const message =
      typeof detail === 'string'
        ? detail
        : detail?.message || data?.message || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data;
}

export const api = {
  // Auth
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => request('/api/auth/me'),
  getDemoAccounts: () => request('/api/auth/demo-accounts'),

  // Employee Portal & Cycles
  getEmployeePortal: () => request('/api/ops/employee-portal'),
  getCycleDetail: (cycleId) => request(`/api/ops/cycles/${encodeURIComponent(cycleId)}`),
  submitCompletion: (payload) =>
    request('/api/ops/completions/submit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Manager & Leadership
  getManagerDashboard: () => request('/api/ops/manager/dashboard'),
  nudgeEmployee: (payload) =>
    request('/api/ops/manager/nudge-employee', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  acknowledgeAlert: (payload, ackToken = '') =>
    request(
      `/api/ops/manager/acknowledge${ackToken ? `?ack_token=${encodeURIComponent(ackToken)}` : ''}`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  getLeadershipEscalations: () => request('/api/ops/leadership/escalations'),
  getAnalytics: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.employee && params.employee !== 'All') qs.set('employee', params.employee);
    if (params.start_date) qs.set('start_date', params.start_date);
    if (params.end_date) qs.set('end_date', params.end_date);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/ops/analytics${query}`);
  },
  getTaskMaster: () => request('/api/ops/task-master'),
  createTaskMaster: (payload) =>
    request('/api/ops/task-master', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTaskMaster: (taskId, payload) =>
    request(`/api/ops/task-master/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getSettings: () => request('/api/ops/settings'),
  updateSettings: (updates) =>
    request('/api/ops/settings', {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    }),
  getSheetsSnapshot: () => request('/api/ops/sheets/snapshot'),
  runAutomation: () => request('/api/ops/automation/run', { method: 'POST' }),

  // AI & ML
  getAiStatus: () => request('/api/ai/status'),
  validateProof: (payload) =>
    request('/api/ai/validate-proof', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  extractOcrUpload: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/ai/ocr-extract', {
      method: 'POST',
      body: form,
      isForm: true,
    });
  },
  predictRisk: (payload, modelChoice = 'best') =>
    request(`/api/ai/ml/predict-risk?model_choice=${encodeURIComponent(modelChoice)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMlMetrics: () => request('/api/ai/ml/metrics'),
  trainMlModels: () => request('/api/ai/ml/train', { method: 'POST' }),
  askAssistant: (question) =>
    request('/api/ai/assistant', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  getDailyReport: () => request('/api/ai/daily-report'),

  // Demo Controls
  getDemoState: () => request('/api/demo/state'),
  toggleDemoMode: (enabled) =>
    request(`/api/demo/toggle?enabled=${enabled}`, { method: 'POST' }),
  advanceClock: (minutes) =>
    request('/api/demo/advance-clock', {
      method: 'POST',
      body: JSON.stringify({ minutes }),
    }),
  resetDemo: () => request('/api/demo/reset', { method: 'POST' }),
  runAllScenarios: () => request('/api/demo/run-all-scenarios', { method: 'POST' }),
};
