import React from 'react';
import { CheckCircle2, FileText, X } from 'lucide-react';
import { formatDateTime } from '../utils/formatters';
import StatusBadge from './StatusBadge';

export default function ProofPreviewModal({ item, onClose }) {
  if (!item) return null;
  const proofUrl = item['Proof URL'] || item['Completion Proof'] || '';
  const isImageUrl = proofUrl.startsWith('/api/ops/proofs/') && !proofUrl.endsWith('.pdf');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold">Submitted Proof &amp; AI Validation Audit</h3>
              <p className="text-xs text-slate-300 font-mono">
                {item['Completion ID'] || item['Cycle ID']}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <span className="text-slate-400 block">Employee</span>
              <span className="font-semibold text-slate-900">{item['Employee Identity'] || item['Assigned Employee']}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Completed At</span>
              <span className="font-semibold text-slate-900">{formatDateTime(item['Completion Timestamp'])}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Ticket ID</span>
              <span className="font-mono font-bold text-blue-700">{item['Ticket ID'] || '—'}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Status</span>
              <StatusBadge status={item['Final Status']?.includes('Completed') ? 'Completed' : item['Final Status'] || item['Status']} />
            </div>
          </div>

          {item['AI Validation Result'] && (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-950">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" /> AI Proof Validation Result
              </p>
              <p className="mt-1">{item['AI Validation Result']}</p>
            </div>
          )}

          {item['Update Notes'] && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-bold text-slate-800 mb-1">Employee Operational Notes</p>
              <p className="text-slate-700">{item['Update Notes']}</p>
            </div>
          )}

          {item['OCR Extracted Text'] && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-950">
              <p className="font-bold mb-1">OCR Extracted Text</p>
              <p className="font-mono text-[11px]">{item['OCR Extracted Text']}</p>
            </div>
          )}

          {isImageUrl ? (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-950 p-2">
              <img src={proofUrl} alt="Submitted proof screenshot" className="max-h-72 mx-auto rounded-lg" />
            </div>
          ) : proofUrl ? (
            <div className="p-3 rounded-xl border border-slate-200 text-slate-700">
              <strong>Proof Reference:</strong> {proofUrl}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
