import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export default function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('employee.a@alloinnoware.com');
  const [password, setPassword] = useState('OpsPilot@2026');
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(user.role === 'employee' ? '/employee' : user.role === 'leadership' ? '/leadership' : '/manager');
    }
  }, [user, navigate]);

  useEffect(() => {
    api.getDemoAccounts().then(setAccounts).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const loggedIn = await login(email, password);
      if (loggedIn.role === 'employee') navigate('/employee');
      else if (loggedIn.role === 'leadership') navigate('/leadership');
      else navigate('/manager');
    } catch (err) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white p-8 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">OpsPilot AI</h1>
              <p className="text-xs text-blue-300 font-medium">Allo Innoware · Founder&apos;s Office</p>
            </div>
          </div>

          <h2 className="mt-10 text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight">
            Intelligent Recurring Task &amp; Escalation Management
          </h2>
          <p className="mt-4 text-slate-300 text-sm lg:text-base max-w-xl leading-relaxed">
            One task. One employee update. One source of truth. Automate recurring operational cycles,
            AI-assisted proof validation, ML delay-risk scoring, and SLA-enforced leadership escalations.
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { title: 'Google Sheets + Apps Script', desc: '7-tab structured operational database & triggers' },
              { title: 'Gemini AI + OCR Validation', desc: 'Ticket ID & WhatsApp screenshot verification' },
              { title: 'Scikit-learn Risk Engine', desc: 'LogReg & Random Forest delay risk prediction' },
              { title: 'SLA Escalation Pipeline', desc: '15m alert → 2h ack SLA → 4h leadership escalation' },
            ].map((f) => (
              <div key={f.title} className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-4">
                <p className="text-sm font-semibold text-white">{f.title}</p>
                <p className="text-xs text-slate-400 mt-1">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-8 text-xs text-slate-500">
          Role-Based Access Control (RBAC) enforced server-side with JWT authentication.
        </p>
      </div>

      {/* Right Login Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 lg:p-12 bg-slate-50">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" /> Secure Sign In
          </div>
          <h3 className="mt-2 text-2xl font-bold text-slate-900">Access OpsPilot AI</h3>
          <p className="text-sm text-slate-500 mt-1">Sign in with your Allo Innoware role credentials.</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In to Workspace'}
            </button>
          </form>

          {accounts.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-2.5">
                <UserCheck className="w-3.5 h-3.5 text-violet-600" /> Quick Fill Demo Account (Password: OpsPilot@2026)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {accounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('OpsPilot@2026');
                    }}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition ${
                      email === acc.email
                        ? 'border-blue-500 bg-blue-50 text-blue-900'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <p className="font-semibold truncate">{acc.name}</p>
                    <p className="text-[11px] text-slate-500 uppercase">{acc.role}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
