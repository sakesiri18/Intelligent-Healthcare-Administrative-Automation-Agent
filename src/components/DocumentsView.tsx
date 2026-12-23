import { useRef, useState } from 'react';
import { FileUp, Loader2, Upload } from 'lucide-react';
import type { AdminDocument, PrivacySettings, ReviewItem, StaffProfile } from '../types';
import { apiClassifyDocument } from '../lib/api';
import { formatTimeAgo, previewRedaction } from '../lib/privacy';
import { getStatusTone, StatusText } from './StatusText';

interface DocumentsViewProps {
  documents: AdminDocument[];
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  onAddDocument: (doc: AdminDocument, reviewItem: ReviewItem, redactionNote?: string) => void;
  onUpdateDocumentStatus: (id: string, status: AdminDocument['status']) => void;
}

const SAMPLE_DOC_TEXT =
  'PRIOR AUTHORIZATION REQUEST — Harborview Outpatient Clinic. Date: 2026-12-22. Plan: Aetna Open Choice. Requested Procedure: Outpatient Knee MRI. Contact Phone: (415) 555-0192. Policy #AET-5104229. Attached: Initial orthopedics consult note. Missing: Attending physician signature on authorization attestation block.';

export function DocumentsView({
  documents,
  privacy,
  activeStaff,
  onAddDocument,
  onUpdateDocumentStatus,
}: DocumentsViewProps) {
  const [fileName, setFileName] = useState('');
  const [docText, setDocText] = useState('');
  const [attachment, setAttachment] = useState<{ mimeType: string; data: string } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(documents[0]?.id || '');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectedDoc = documents.find((d) => d.id === selectedId) || documents[0] || null;
  const redactionPreview = previewRedaction(docText, privacy.redactBeforeAi);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);
    if (file.type.startsWith('text/')) {
      const reader = new FileReader();
      reader.onload = () => setDocText(String(reader.result || ''));
      reader.readAsText(file);
      setAttachment(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({ mimeType: file.type, data: base64 });
    };
    reader.readAsDataURL(file);
  };

  const handleClassify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docText.trim() && !attachment) return;
    setProcessing(true);
    setError(null);
    try {
      const finalName = fileName.trim() || `admin_document_${Date.now()}.txt`;
      const { classification, privacy: pMeta } = await apiClassifyDocument({
        text: docText.trim(),
        fileName: finalName,
        redactPii: privacy.redactBeforeAi,
        attachment: attachment ?? undefined,
      });

      const newDoc: AdminDocument = {
        id: `doc-${Date.now()}`,
        fileName: finalName,
        uploadedAt: new Date().toISOString(),
        category: classification.category,
        routingQueue: classification.routingQueue,
        patientHint: classification.extractedPatientHint || 'Unmatched — verify patient chart',
        documentDate: classification.documentDate || new Date().toISOString().slice(0, 10),
        summary: classification.summary,
        sensitivityLevel: classification.sensitivityLevel,
        keyFields: classification.keyFields || [],
        missingItems: classification.missingItems || [],
        status: classification.missingItems.length > 0 ? 'Flagged' : 'Pending Review',
        reviewNote: classification.reviewNote,
      };

      const reviewItem: ReviewItem = {
        id: `rev-${Date.now()}`,
        workflow: 'document',
        title: `Verify & file ${newDoc.category}: ${newDoc.fileName}`,
        subtitle: `Routing to ${newDoc.routingQueue} · ${newDoc.sensitivityLevel}`,
        priority: newDoc.missingItems.length > 0 ? 'High' : 'Normal',
        summary: newDoc.summary,
        proposedAction:
          newDoc.missingItems.length > 0
            ? `Hold filing and request missing items: ${newDoc.missingItems.join(', ')}`
            : `Approve classification and file to ${newDoc.routingQueue}.`,
        draftContent: newDoc.reviewNote,
        checklist: [
          'Confirm correct patient chart match',
          'Check signature and document date completeness',
          ...newDoc.missingItems.map((item) => `Follow up on missing item: ${item}`),
        ],
        createdAt: new Date().toISOString(),
        createdBy: activeStaff.name,
        status: 'Pending',
        redactionCount: pMeta.redactionCount,
        linkedEntityId: newDoc.id,
      };

      onAddDocument(
        newDoc,
        reviewItem,
        pMeta.redactionCount > 0
          ? `Masked ${pMeta.redactionCount} identifiers while classifying ${finalName}.`
          : undefined
      );
      setSelectedId(newDoc.id);
      setDocText('');
      setFileName('');
      setAttachment(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to classify document.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload & AI Classification Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Intake & classify document</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload an image, PDF, or text file — or paste extracted text — to auto-route and flag missing fields for human verification.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setFileName('aetna_prior_auth_request_dec2026.txt');
              setDocText(SAMPLE_DOC_TEXT);
              setAttachment(null);
            }}
            className="text-xs font-medium text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            Load sample fax text
          </button>
        </div>

        <form onSubmit={handleClassify} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Document label / filename</span>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="e.g. orthopedic_referral_page1.pdf"
                className="mt-1 w-full h-9 px-3 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </label>
            <div className="flex items-end">
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf,text/plain"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full h-9 inline-flex items-center justify-center gap-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="truncate">
                  {attachment ? 'File attached' : 'Upload PDF / Image'}
                </span>
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            value={docText}
            onChange={(e) => setDocText(e.target.value)}
            placeholder="Paste administrative text from fax, referral letter, or insurance notice…"
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {privacy.redactBeforeAi && docText.trim() && redactionPreview.count > 0 ? (
                <span className="text-teal-800 font-medium">
                  {redactionPreview.count} identifier(s) ({redactionPreview.labels.join(', ')}) will be redacted before processing.
                </span>
              ) : (
                <span>Stateless processing: documents are not retained on the AI server.</span>
              )}
            </div>

            <button
              type="submit"
              disabled={processing || (!docText.trim() && !attachment)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer whitespace-nowrap"
            >
              {processing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Classifying…</span>
                </>
              ) : (
                <>
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Classify & Route Document</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {error}
            </div>
          )}
        </form>
      </section>

      {/* Repository Split */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
          {documents.map((doc) => {
            const active = selectedDoc?.id === doc.id;
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => setSelectedId(doc.id)}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  active ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-slate-900 truncate">
                    {doc.fileName}
                  </span>
                  <StatusText label={doc.status} tone={getStatusTone(doc.status)} />
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {doc.category} · {doc.routingQueue}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {doc.patientHint} · {doc.sensitivityLevel}
                </div>
              </button>
            );
          })}
        </div>

        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {selectedDoc ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="min-w-0">
                  <h2 className="font-mono text-sm font-semibold text-slate-900 break-all">
                    {selectedDoc.fileName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedDoc.category} · Routed to {selectedDoc.routingQueue} · Uploaded{' '}
                    <span className="font-mono tabular-nums">
                      {formatTimeAgo(selectedDoc.uploadedAt)}
                    </span>
                  </p>
                </div>
                <StatusText label={selectedDoc.status} tone={getStatusTone(selectedDoc.status)} />
              </div>

              <div className="space-y-1.5 text-sm">
                <div className="text-xs font-semibold text-slate-500">Administrative summary</div>
                <p className="text-slate-700 leading-relaxed">{selectedDoc.summary}</p>
              </div>

              {selectedDoc.keyFields.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-slate-500 mb-2">Extracted metadata</div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {selectedDoc.keyFields.map((field) => (
                      <div key={field.label} className="border-t border-slate-100 pt-2">
                        <dt className="text-slate-500">{field.label}</dt>
                        <dd className="mt-0.5 font-medium text-slate-900">{field.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {selectedDoc.missingItems.length > 0 && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-amber-900">Missing items flagged</div>
                  <ul className="list-disc list-inside text-amber-800 space-y-0.5">
                    {selectedDoc.missingItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Reviewer note:</span>{' '}
                {selectedDoc.reviewNote}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onUpdateDocumentStatus(selectedDoc.id, 'Filed')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                >
                  Approve & Mark Filed
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateDocumentStatus(selectedDoc.id, 'Flagged')}
                  className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                >
                  Flag for Follow-Up
                </button>
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500">Select a document to inspect extracted fields.</div>
          )}
        </div>
      </div>
    </div>
  );
}
