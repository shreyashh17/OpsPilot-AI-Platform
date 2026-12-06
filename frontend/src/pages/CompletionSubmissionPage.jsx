import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, FileUp, Sparkles } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import { usePollingData } from '../hooks/usePollingData';
import { api } from '../services/api';
import { formatDateTime, readFileAsDataUrl } from '../utils/formatters';

export default function CompletionSubmissionPage() {
  const navigate = useNavigate();
  const { data, loading, refresh } = usePollingData(() => api.getEmployeePortal(), []);
  const openCycles = (data?.all_cycles || []).filter((c) => c['Status'] !== 'Completed');

  const [selectedCycleId, setSelectedCycleId] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [dailyUpdate, setDailyUpdate] = useState('');
  const [proofReference, setProofReference] = useState('');
  const [comments, setComments] = useState('');
  const [screenshotB64, setScreenshotB64] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [aiResult, setAiResult] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedCycle =
    openCycles.find((c) => c['Cycle ID'] === selectedCycleId) || openCycles[0] || null;
  const isWhatsApp = (selectedCycle?.['Proof Type'] || '').toLowerCase().includes('whatsapp');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScreenshotName(file.name);
    setScreenshotB64(await readFileAsDataUrl(file));
  };

  const handleValidate = async () => {
    if (!selectedCycle) return;
    setError('');
    try {
      const res = await api.validateProof({
        task_id: selectedCycle['Task ID'],
        task_name: selectedCycle['Task Name'],
        task_description: selectedCycle['Description'],
        required_proof_type: selectedCycle['Proof Type'],
        employee_submission: `${dailyUpdate} ${comments}`.trim(),
        ticket_id: ticketId || null,
        proof_reference: proofReference || null,
        image_base64: screenshotB64 || null,
      });
      setAiResult(res);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedCycle) return;
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.submitCompletion({
        cycle_id: selectedCycle['Cycle ID'],
        ticket_id: ticketId || null,
        daily_update: dailyUpdate || null,
        proof_reference: proofReference || null,
        comments: comments || null,
        screenshot_base64: screenshotB64 || null,
        screenshot_filename: screenshotName || null,
      });
      setSuccessMsg(
        `Recorded ${res.completion_record['Completion ID']}! Next cycle generated: ${
          res.next_cycles_generated.map((c) => c['Cycle ID']).join(', ') || 'Pending'
        }`
      );
      setTicketId('');
      setDailyUpdate('');
      setProofReference('');
      setComments('');
      setScreenshotB64('');
      setScreenshotName('');
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) return <div className="p-8 text-sm text-slate-500">Loading open tasks...</div>;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Completion Submission Portal</h1>
        <p className="text-sm text-slate-500 mt-1">
          Submit proof once. OpsPilot AI validates your Ticket ID or WhatsApp screenshot and triggers the next recurring cycle.
        </p>

        {openCycles.length === 0 ? (
          <div className="mt-6 p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900">
            All your assigned task cycles are currently completed!{' '}
            <button onClick={() => navigate('/employee')} className="underline font-semibold ml-1">
              Return to Dashboard
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Select Active Task Cycle</label>
              <select
                value={selectedCycle?.['Cycle ID'] || ''}
                onChange={(e) => {
                  setSelectedCycleId(e.target.value);
                  setAiResult(null);
                }}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
              >
                {openCycles.map((c) => (
                  <option key={c['Cycle ID']} value={c['Cycle ID']}>
                    {c['Cycle ID']} — {c['Task Name']} ({c['Status']} · Due {formatDateTime(c['Due Date'])})
                  </option>
                ))}
              </select>
            </div>

            {selectedCycle && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="flex items-center gap-2">
                  <StatusBadge status={selectedCycle['Status']} />
                  <span className="font-semibold text-slate-800">Required Proof: {selectedCycle['Proof Type']}</span>
                </div>
                <p className="text-slate-600 mt-1">{selectedCycle['Description']}</p>
              </div>
            )}

            {!isWhatsApp ? (
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Portal Ticket ID *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., TKT-2026-1042"
                  value={ticketId}
                  onChange={(e) => setTicketId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Daily Operational Update *</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Enter the operational update shared in the WhatsApp Operations group..."
                  value={dailyUpdate}
                  onChange={(e) => setDailyUpdate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Screenshot Upload</label>
                <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:border-blue-400">
                  <FileUp className="w-4 h-4 text-blue-600" />
                  <span className="text-xs text-slate-700 truncate">{screenshotName || 'Upload PNG/JPG'}</span>
                  <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
                </label>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">Proof Reference (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g., WA-OPS-20261206"
                  value={proofReference}
                  onChange={(e) => setProofReference(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Comments</label>
              <input
                type="text"
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            {aiResult && (
              <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-950">
                <p className="font-bold">
                  AI Validation: {aiResult.validation_status} ({Math.round(aiResult.confidence_score * 100)}%)
                </p>
                <p className="mt-1">{aiResult.explanation}</p>
              </div>
            )}

            {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs">{error}</div>}
            {successMsg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">{successMsg}</div>}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={handleValidate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-violet-300 bg-violet-50 text-violet-700 text-sm font-semibold"
              >
                <Sparkles className="w-4 h-4" /> AI Pre-Check
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" /> {submitting ? 'Submitting...' : 'Submit Completion'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
