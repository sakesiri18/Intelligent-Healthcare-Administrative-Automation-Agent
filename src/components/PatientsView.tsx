import { useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { Patient, PrivacySettings, ReviewItem, StaffProfile } from '../types';
import { apiParseIntake } from '../lib/api';
import type { ParsedIntakeDraft } from '../lib/api';
import {
  maskDob,
  maskEmail,
  maskPhone,
  maskPolicy,
  previewRedaction,
} from '../lib/privacy';
import { Modal } from './Modal';
import { getStatusTone, StatusText } from './StatusText';

interface PatientsViewProps {
  patients: Patient[];
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  intakeModalOpen: boolean;
  onSetIntakeModalOpen: (open: boolean) => void;
  onToggleMask: () => void;
  onAddPatient: (patient: Patient, reviewItem?: ReviewItem, redactionNote?: string) => void;
  onUpdatePatientStatus: (patientId: string, status: Patient['status']) => void;
  onDeletePatient: (patientId: string) => void;
}

const SAMPLE_INTAKE_TEXT =
  'Incoming referral note: Elena Rostova, DOB 1979-08-14. Phone (415) 555-0173, Email elena.rostova@example.org. Insurance: BlueShield PPO, Policy #BSP-3940221. Requesting Cardiology consultation for routine palpitation follow-up. Preferred provider: Dr. Samuel Okafor. No known drug allergies.';

export function PatientsView({
  patients,
  privacy,
  activeStaff,
  intakeModalOpen,
  onSetIntakeModalOpen,
  onToggleMask,
  onAddPatient,
  onUpdatePatientStatus,
  onDeletePatient,
}: PatientsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | Patient['status']>('All');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // New intake modal state
  const [intakeMode, setIntakeMode] = useState<'ai' | 'manual'>('ai');
  const [rawIntakeText, setRawIntakeText] = useState('');
  const [attachment, setAttachment] = useState<{
    fileName: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [aiDraftMeta, setAiDraftMeta] = useState<{
    missingFields: string[];
    reviewFlags: string[];
    summary: string;
    redactionCount: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    phone: '',
    email: '',
    insuranceProvider: '',
    policyNumber: '',
    department: 'Primary Care',
    preferredProvider: '',
    allergiesOrNotes: '',
  });

  const filteredPatients = patients.filter((p) => {
    const matchesStatus = statusFilter === 'All' || p.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.mrn.toLowerCase().includes(q) ||
      p.department.toLowerCase().includes(q) ||
      p.insuranceProvider.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  const resetModal = () => {
    setRawIntakeText('');
    setAttachment(null);
    setParseError(null);
    setAiDraftMeta(null);
    setForm({
      fullName: '',
      dateOfBirth: '',
      phone: '',
      email: '',
      insuranceProvider: '',
      policyNumber: '',
      department: 'Primary Care',
      preferredProvider: '',
      allergiesOrNotes: '',
    });
  };

  const handleCloseModal = () => {
    onSetIntakeModalOpen(false);
    resetModal();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('text/')) {
      const reader = new FileReader();
      reader.onload = () => setRawIntakeText(String(reader.result || ''));
      reader.readAsText(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({ fileName: file.name, mimeType: file.type, data: base64 });
    };
    reader.readAsDataURL(file);
  };

  const handleRunAiExtract = async () => {
    if (!rawIntakeText.trim() && !attachment) return;
    setParsing(true);
    setParseError(null);
    try {
      const { draft, privacy: pMeta } = await apiParseIntake({
        text: rawIntakeText.trim(),
        redactPii: privacy.redactBeforeAi,
        attachment: attachment ?? undefined,
      });
      applyDraftToForm(draft, pMeta.redactionCount);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not extract intake details.');
    } finally {
      setParsing(false);
    }
  };

  const applyDraftToForm = (draft: ParsedIntakeDraft, redactionCount: number) => {
    setForm({
      fullName: draft.fullName || '',
      dateOfBirth: draft.dateOfBirth || '',
      phone: draft.phone || '',
      email: draft.email || '',
      insuranceProvider: draft.insuranceProvider || '',
      policyNumber: draft.policyNumber || '',
      department: draft.department || 'Primary Care',
      preferredProvider: draft.preferredProvider || '',
      allergiesOrNotes: [draft.visitReason, draft.allergiesOrNotes].filter(Boolean).join(' — '),
    });
    setAiDraftMeta({
      missingFields: draft.missingFields || [],
      reviewFlags: draft.reviewFlags || [],
      summary: draft.summary || '',
      redactionCount,
    });
    setIntakeMode('manual');
  };

  const handleSavePatient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) return;

    const nextMrnNum = 48215 + patients.length;
    const isFromAi = aiDraftMeta !== null;
    const needsReview =
      privacy.requireSupervisorApproval &&
      (isFromAi || !activeStaff.canApproveOutbound);

    const newPatient: Patient = {
      id: `pat-${Date.now()}`,
      mrn: `MRN-${nextMrnNum}`,
      fullName: form.fullName.trim(),
      dateOfBirth: form.dateOfBirth.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      insuranceProvider: form.insuranceProvider.trim() || 'Self-Pay / Unspecified',
      policyNumber: form.policyNumber.trim(),
      department: form.department.trim() || 'Primary Care',
      preferredProvider: form.preferredProvider.trim() || 'Assigned at Check-In',
      allergiesOrNotes: form.allergiesOrNotes.trim(),
      status: needsReview ? 'Pending Review' : 'Verified',
      registeredAt: new Date().toISOString(),
      source: isFromAi ? 'AI Intake Draft' : 'Manual Entry',
    };

    const reviewItem: ReviewItem | undefined = needsReview
      ? {
          id: `rev-${Date.now()}`,
          workflow: 'registration',
          title: `Verify new patient registration: ${newPatient.fullName}`,
          subtitle: `${newPatient.department} · ${newPatient.mrn}`,
          priority: (aiDraftMeta?.reviewFlags.length ?? 0) > 0 ? 'High' : 'Normal',
          summary:
            aiDraftMeta?.summary ||
            `Registration created by ${activeStaff.name}; confirm demographics and insurance prior to check-in.`,
          proposedAction: `Mark ${newPatient.mrn} as Verified.`,
          draftContent: `Name: ${newPatient.fullName} | Dept: ${newPatient.department} | Payer: ${newPatient.insuranceProvider}`,
          checklist: [
            'Verify legal name and date of birth against photo ID',
            'Confirm active insurance coverage',
            ...(aiDraftMeta?.missingFields.map((f) => `Collect missing field: ${f}`) || []),
          ],
          createdAt: new Date().toISOString(),
          createdBy: activeStaff.name,
          status: 'Pending',
          redactionCount: aiDraftMeta?.redactionCount ?? 0,
          linkedEntityId: newPatient.id,
        }
      : undefined;

    onAddPatient(
      newPatient,
      reviewItem,
      aiDraftMeta && aiDraftMeta.redactionCount > 0
        ? `Masked ${aiDraftMeta.redactionCount} identifiers during AI intake extraction.`
        : undefined
    );
    handleCloseModal();
  };

  const redactionPreview = previewRedaction(rawIntakeText, privacy.redactBeforeAi);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, MRN, payer…"
              aria-label="Search patients"
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md" role="tablist" aria-label="Filter patient status">
            {(['All', 'Verified', 'Pending Review', 'Incomplete'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab}
                onClick={() => setStatusFilter(tab)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMask}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            {privacy.maskIdentifiersInUi ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                <span>Reveal Identifiers</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Mask Identifiers</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSetIntakeModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Intake</span>
          </button>
        </div>
      </div>

      {/* Registry Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="px-4 py-3 whitespace-nowrap">MRN</th>
                <th className="px-4 py-3 whitespace-nowrap">Patient</th>
                <th className="px-4 py-3 whitespace-nowrap">DOB</th>
                <th className="px-4 py-3 whitespace-nowrap">Contact</th>
                <th className="px-4 py-3 whitespace-nowrap">Insurance & Policy</th>
                <th className="px-4 py-3 whitespace-nowrap">Department</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                    No patients match your current search or filter.
                  </td>
                </tr>
              ) : (
                filteredPatients.map((patient) => (
                  <tr key={patient.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {patient.mrn}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelectedPatient(patient)}
                        className="font-semibold text-slate-900 hover:text-teal-800 cursor-pointer text-left"
                      >
                        {patient.fullName}
                      </button>
                      <div className="text-xs text-slate-500">{patient.source}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {maskDob(patient.dateOfBirth, privacy.maskIdentifiersInUi)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-mono tabular-nums">
                        {maskPhone(patient.phone, privacy.maskIdentifiersInUi)}
                      </div>
                      <div className="text-slate-500 truncate max-w-[180px]">
                        {maskEmail(patient.email, privacy.maskIdentifiersInUi)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="text-slate-800 font-medium">{patient.insuranceProvider}</div>
                      <div className="font-mono tabular-nums text-slate-500">
                        {maskPolicy(patient.policyNumber, privacy.maskIdentifiersInUi) || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {patient.department}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText label={patient.status} tone={getStatusTone(patient.status)} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedPatient(patient)}
                        className="text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Intake Modal */}
      <Modal
        open={intakeModalOpen}
        onClose={handleCloseModal}
        title="Register patient intake"
        subtitle="Extract fields with AI privacy masking or enter patient details manually."
      >
        <div className="space-y-5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit">
            <button
              type="button"
              onClick={() => setIntakeMode('ai')}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                intakeMode === 'ai' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              AI Intake Extraction
            </button>
            <button
              type="button"
              onClick={() => setIntakeMode('manual')}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                intakeMode === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Verification & Save
            </button>
          </div>

          {intakeMode === 'ai' ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="intake-raw-text" className="text-xs font-semibold text-slate-700">
                    Referral note or intake transcript
                  </label>
                  <button
                    type="button"
                    onClick={() => setRawIntakeText(SAMPLE_INTAKE_TEXT)}
                    className="text-xs text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
                  >
                    Load sample note
                  </button>
                </div>
                <textarea
                  id="intake-raw-text"
                  rows={5}
                  value={rawIntakeText}
                  onChange={(e) => setRawIntakeText(e.target.value)}
                  placeholder="Paste unstructured intake text, fax cover notes, or referral email…"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{attachment ? attachment.fileName : 'Attach intake form'}</span>
                  </button>
                  {attachment && (
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="text-xs text-slate-500 hover:text-red-700 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={parsing || (!rawIntakeText.trim() && !attachment)}
                  onClick={handleRunAiExtract}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {parsing ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Extracting draft…</span>
                    </>
                  ) : (
                    <span>Extract Draft for Review</span>
                  )}
                </button>
              </div>

              {privacy.redactBeforeAi && rawIntakeText.trim() && redactionPreview.count > 0 && (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <span className="font-semibold text-teal-800">Privacy check:</span>{' '}
                  {redactionPreview.count} sensitive identifier{redactionPreview.count === 1 ? '' : 's'} ({redactionPreview.labels.join(', ')}) will be masked before server-side AI extraction.
                </div>
              )}

              {parseError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {parseError}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSavePatient} className="space-y-4">
              {aiDraftMeta && (
                <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-md space-y-1.5 text-xs">
                  <div className="font-semibold text-teal-900">
                    AI extraction complete — please verify every field before saving
                  </div>
                  <p className="text-teal-800">{aiDraftMeta.summary}</p>
                  {aiDraftMeta.missingFields.length > 0 && (
                    <div className="text-amber-800">
                      Missing: {aiDraftMeta.missingFields.join(', ')}
                    </div>
                  )}
                  {aiDraftMeta.reviewFlags.length > 0 && (
                    <div className="text-red-800">
                      Review notes: {aiDraftMeta.reviewFlags.join(' · ')}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Full name *</span>
                  <input
                    required
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Date of birth</span>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Phone number</span>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Email</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Insurance payer</span>
                  <input
                    type="text"
                    value={form.insuranceProvider}
                    onChange={(e) => setForm({ ...form, insuranceProvider: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Policy / Member ID</span>
                  <input
                    type="text"
                    value={form.policyNumber}
                    onChange={(e) => setForm({ ...form, policyNumber: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Department</span>
                  <select
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  >
                    <option>Primary Care</option>
                    <option>Cardiology</option>
                    <option>Orthopedics</option>
                    <option>Dermatology</option>
                    <option>Neurology</option>
                    <option>Pediatrics</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Preferred provider</span>
                  <input
                    type="text"
                    value={form.preferredProvider}
                    onChange={(e) => setForm({ ...form, preferredProvider: e.target.value })}
                    className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700">Administrative notes & preferences</span>
                <textarea
                  rows={2}
                  value={form.allergiesOrNotes}
                  onChange={(e) => setForm({ ...form, allergiesOrNotes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  {privacy.requireSupervisorApproval && (aiDraftMeta || !activeStaff.canApproveOutbound)
                    ? 'Save & Submit for Verification'
                    : 'Save Verified Record'}
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      {/* Patient Detail Modal */}
      <Modal
        open={Boolean(selectedPatient)}
        onClose={() => setSelectedPatient(null)}
        title={selectedPatient?.fullName || ''}
        subtitle={
          selectedPatient
            ? `${selectedPatient.mrn} · ${selectedPatient.department} · ${selectedPatient.source}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {selectedPatient && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <StatusText
                label={selectedPatient.status}
                tone={getStatusTone(selectedPatient.status)}
              />
              {activeStaff.canApproveOutbound && selectedPatient.status !== 'Verified' && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdatePatientStatus(selectedPatient.id, 'Verified');
                    setSelectedPatient({ ...selectedPatient, status: 'Verified' });
                  }}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  Mark Verified
                </button>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-slate-500">Date of birth</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {maskDob(selectedPatient.dateOfBirth, privacy.maskIdentifiersInUi)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Phone</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {maskPhone(selectedPatient.phone, privacy.maskIdentifiersInUi)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Email</dt>
                <dd className="mt-0.5 text-slate-900">
                  {maskEmail(selectedPatient.email, privacy.maskIdentifiersInUi)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Insurance payer</dt>
                <dd className="mt-0.5 text-slate-900 font-medium">
                  {selectedPatient.insuranceProvider}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Policy number</dt>
                <dd className="mt-0.5 font-mono tabular-nums text-slate-900">
                  {maskPolicy(selectedPatient.policyNumber, privacy.maskIdentifiersInUi) || '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Preferred provider</dt>
                <dd className="mt-0.5 text-slate-900">{selectedPatient.preferredProvider}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Administrative notes</dt>
                <dd className="mt-0.5 text-slate-700 leading-relaxed">
                  {selectedPatient.allergiesOrNotes || 'None recorded.'}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  onDeletePatient(selectedPatient.id);
                  setSelectedPatient(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Remove record</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
