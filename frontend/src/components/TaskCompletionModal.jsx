import React, { useState } from 'react';
import { CheckCircle2, FileUp, ShieldAlert, Sparkles, X } from 'lucide-react';
import { api } from '../services/api';
import { formatDateTime, readFileAsDataUrl } from '../utils/formatters';
import StatusBadge from './StatusBadge';

export default function TaskCompletionModal({ cycle, onClose, onCompleted }) {
  const isWhatsApp = (cycle['Proof Type'] || '').toLowerCase().includes('whatsapp');

  const [ticketId, setTicketId] = useState('');
  const [dailyUpdate, setDailyUpdate] = useState('');
  const [proofReference, setProofReference] = useState('');
  const [comments, setComments] = useState('');
  const [screenshotB64, setScreenshotB64] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [ocrPreview, setOcrPreview] = useState(null);
  const [aiPreview, setAiPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [validating, setValidating] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setScreenshotB64(dataUrl);
      setScreenshotName(file.name);
      const ocrRes = await api.extractOcrUpload(file);
      setOcrPreview(ocrRes);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAiPreCheck = async () => {
    setValidating(true);
    setError('');
    try {
      const res = await api.validateProof({
        task_id: cycle['Task ID'],
        task_name: cycle['Task Name'],
        task_description: cycle['Description'] || cycle['Task Name'],
        required_proof_type: cycle['Proof Type'] || 'Ticket ID',
        employee_submission: `${dailyUpdate} ${comments}`.trim(),
        ticket_id: ticketId || null,
        proof_reference: proofReference || null,
        extracted_ocr_text: ocrPreview?.extracted_text || null,
        image_base64: screenshotB64 || null,
      });
      setAiPreview(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await api.submitCompletion({
        cycle_id: cycle['Cycle ID'],
        ticket_id: ticketId || null,
        daily_update: dailyUpdate || null,
        proof_reference: proofReference || null,
        comments: comments || null,
        screenshot_base64: screenshotB64 || null,
        screenshot_filename: screenshotName || null,
      });
      if (onCompleted) onCompleted(res);
    } catch (err) {
      const validationDetail = err.payload?.detail?.validation;
      if (validationDetail) setAiPreview(validationDetail);
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between p-5 border-b border-slate-100 bg-slate-900 text-white rounded-t-2xl">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-600/30 text-blue-200">
                {cycle['Cycle ID']}
              </span>
              <StatusBadge status={cycle['Status']} />
            </div>
            <h3 className="text-lg font-bold mt-2">{cycle['Task Name']}</h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Due: {formatDateTime(cycle['Due Date'])} · Frequency: {cycle['Frequency']} · Required Proof:{' '}
              {cycle['Proof Type']}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
            <p className="font-semibold text-slate-900 mb-1">Task Instructions</p>
            <p>{cycle['Description']}</p>
            {isWhatsApp && (
              <p className="mt-2 text-blue-700 font-medium">
                WhatsApp Workflow: First share your operational update in the designated WhatsApp group, then
                upload the screenshot (or approved proof reference) and enter your summary below.
              </p>
            )}
          </div>

          {!isWhatsApp ? (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Portal Ticket ID <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g., TKT-2026-1042"
                value={ticketId}
                onChange={(e) => setTicketId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
              <p className="text-xs text-slate-500 mt-1">
                Accepted prefixes: TKT, INC, REQ, OPS (e.g., TKT-2026-1042).
              </p>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Daily Operational Update Summary <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={3}
                required
                placeholder="Summarize the operational update you shared in the WhatsApp Operations group..."
                value={dailyUpdate}
                onChange={(e) => setDailyUpdate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                {isWhatsApp ? 'WhatsApp Screenshot Upload' : 'Optional Supporting Screenshot'}
              </label>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-xl p-3 cursor-pointer hover:border-blue-400 hover:bg-blue-50/30 transition">
                <FileUp className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-medium text-slate-700 truncate">
                  {screenshotName || 'Choose PNG/JPG screenshot'}
                </span>
                <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Proof Reference / Link {isWhatsApp && !screenshotB64 ? '(if no image)' : '(Optional)'}
              </label>
              <input
                type="text"
                placeholder="e.g., WA-OPS-20261206 or Drive link"
                value={proofReference}
                onChange={(e) => setProofReference(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Additional Comments (Optional)
            </label>
            <input
              type="text"
              placeholder="Any operational notes for the manager..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {ocrPreview && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs">
              <p className="font-semibold text-blue-900">
                OCR Inspection ({ocrPreview.ocr_engine})
              </p>
              <p className="text-blue-800 mt-1">
                {ocrPreview.extracted_text || 'Image verified; no embedded/OCR text detected locally.'}
              </p>
            </div>
          )}

          {aiPreview && (
            <div
              className={`rounded-xl p-3.5 border text-xs ${
                aiPreview.validation_status === 'Valid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : aiPreview.validation_status === 'Invalid'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold">
                  AI Proof Validation: {aiPreview.validation_status} (
                  {Math.round((aiPreview.confidence_score || 0) * 100)}% confidence)
                </span>
                <span className="text-[11px] opacity-75">{aiPreview.validation_engine}</span>
              </div>
              <p className="mt-1">{aiPreview.explanation}</p>
              {aiPreview.missing_information?.length > 0 && (
                <ul className="list-disc ml-4 mt-1 space-y-0.5">
                  {aiPreview.missing_information.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-800 p-3 rounded-xl text-xs">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleAiPreCheck}
              disabled={validating || submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100 text-sm font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {validating ? 'Validating...' : 'AI Pre-Check Proof'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Submit Completion'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
