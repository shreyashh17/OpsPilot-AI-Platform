import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import DashboardLayout from './layouts/DashboardLayout';
import AIOpsAssistantPage from './pages/AIOpsAssistantPage';
import AnalyticsPage from './pages/AnalyticsPage';
import CompletionSubmissionPage from './pages/CompletionSubmissionPage';
import EmployeeDashboardPage from './pages/EmployeeDashboardPage';
import EmployeeTaskDetailsPage from './pages/EmployeeTaskDetailsPage';
import EscalationDetailsPage from './pages/EscalationDetailsPage';
import LeadershipDashboardPage from './pages/LeadershipDashboardPage';
import LoginPage from './pages/LoginPage';
import ManagerAcknowledgementPage from './pages/ManagerAcknowledgementPage';
import ManagerDashboardPage from './pages/ManagerDashboardPage';
import SettingsTaskMasterPage from './pages/SettingsTaskMasterPage';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Verifying session...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === 'employee' ? '/employee' : '/manager'} replace />;
  }
  return children;
}

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'employee') return <Navigate to="/employee" replace />;
  if (user.role === 'leadership') return <Navigate to="/leadership" replace />;
  return <Navigate to="/manager" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            <Route
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/employee" element={<EmployeeDashboardPage />} />
              <Route path="/employee/tasks/:cycleId" element={<EmployeeTaskDetailsPage />} />
              <Route path="/employee/submit" element={<CompletionSubmissionPage />} />

              <Route
                path="/manager"
                element={
                  <ProtectedRoute allowedRoles={['manager', 'leadership']}>
                    <ManagerDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/manager/acknowledge"
                element={
                  <ProtectedRoute allowedRoles={['manager', 'leadership']}>
                    <ManagerAcknowledgementPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/leadership"
                element={
                  <ProtectedRoute allowedRoles={['leadership', 'manager']}>
                    <LeadershipDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/leadership/escalations/:cycleId"
                element={
                  <ProtectedRoute allowedRoles={['leadership', 'manager']}>
                    <EscalationDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute allowedRoles={['manager', 'leadership']}>
                    <AnalyticsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/assistant"
                element={
                  <ProtectedRoute allowedRoles={['manager', 'leadership']}>
                    <AIOpsAssistantPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute allowedRoles={['manager', 'leadership']}>
                    <SettingsTaskMasterPage />
                  </ProtectedRoute>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
