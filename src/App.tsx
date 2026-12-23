/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import type {
  AdminDocument,
  Appointment,
  AuditEvent,
  BillingInquiry,
  InsuranceCase,
  MediAdminState,
  NavSection,
  Patient,
  PrivacySettings,
  ReminderLog,
  ReviewItem,
} from './types';
import { INITIAL_STATE, STAFF_PROFILES } from './data/seedData';
import { Sidebar } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { PatientsView } from './components/PatientsView';
import { AppointmentsView } from './components/AppointmentsView';
import { BillingView } from './components/BillingView';
import { DocumentsView } from './components/DocumentsView';
import { SupervisionView } from './components/SupervisionView';

const STORAGE_KEY = 'mediadmin_ai_workspace_v1';

const SECTION_META: Record<NavSection, { breadcrumb: string; title: string; subtitle: string }> = {
  overview: {
    breadcrumb: 'Harborview Clinic / Overview',
    title: 'Operations overview',
    subtitle: 'Coordinate routine clinic administration with privacy masking and human review.',
  },
  patients: {
    breadcrumb: 'Harborview Clinic / Patients',
    title: 'Patients & registration',
    subtitle: 'Search patient records, mask sensitive identifiers, and verify AI-extracted intake drafts.',
  },
  appointments: {
    breadcrumb: 'Harborview Clinic / Appointments',
    title: 'Appointments & reminders',
    subtitle: 'Manage daily visits and prepare minimum-necessary reminder drafts before release.',
  },
  billing: {
    breadcrumb: 'Harborview Clinic / Insurance & Billing',
    title: 'Insurance & billing',
    subtitle: 'Coordinate eligibility checks, prior authorizations, and patient billing inquiries.',
  },
  documents: {
    breadcrumb: 'Harborview Clinic / Documents',
    title: 'Document handling',
    subtitle: 'Classify incoming referrals, cards, and notices, flag missing items, and route for filing.',
  },
  supervision: {
    breadcrumb: 'Harborview Clinic / Review & Audit',
    title: 'Human supervision & audit log',
    subtitle: 'Approve or return queued drafts, inspect privacy events, and export audit records.',
  },
};

function loadInitialState(): MediAdminState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<MediAdminState>;
    if (!Array.isArray(parsed.patients) || !Array.isArray(parsed.appointments)) {
      return INITIAL_STATE;
    }
    return {
      patients: parsed.patients,
      appointments: parsed.appointments,
      reminders: parsed.reminders ?? INITIAL_STATE.reminders,
      insuranceCases: parsed.insuranceCases ?? INITIAL_STATE.insuranceCases,
      billingInquiries: parsed.billingInquiries ?? INITIAL_STATE.billingInquiries,
      documents: parsed.documents ?? INITIAL_STATE.documents,
      reviewQueue: parsed.reviewQueue ?? INITIAL_STATE.reviewQueue,
      auditLog: parsed.auditLog ?? INITIAL_STATE.auditLog,
      privacy: {
        ...INITIAL_STATE.privacy,
        ...(parsed.privacy ?? {}),
      },
    };
  } catch {
    return INITIAL_STATE;
  }
}

export default function App() {
  const [state, setState] = useState<MediAdminState>(() => loadInitialState());
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [activeStaffId, setActiveStaffId] = useState<string>(STAFF_PROFILES[0].id);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);

  const activeStaff =
    STAFF_PROFILES.find((s) => s.id === activeStaffId) || STAFF_PROFILES[0];

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  }, [state]);

  const appendAudit = (
    prev: MediAdminState,
    category: AuditEvent['category'],
    action: string,
    detail: string
  ): AuditEvent[] => [
    {
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      actorName: activeStaff.name,
      actorRole: activeStaff.role,
      category,
      action,
      detail,
    },
    ...prev.auditLog,
  ];

  const handleOpenNewIntake = () => {
    setActiveSection('patients');
    setIntakeModalOpen(true);
  };

  const handleToggleMask = () => {
    setState((prev) => {
      const nextMask = !prev.privacy.maskIdentifiersInUi;
      return {
        ...prev,
        privacy: { ...prev.privacy, maskIdentifiersInUi: nextMask },
        auditLog: appendAudit(
          prev,
          'Privacy',
          nextMask ? 'Masked patient identifiers' : 'Revealed patient identifiers',
          nextMask
            ? 'Re-enabled UI identifier masking across patient and policy views.'
            : 'Temporarily unmasked contact and policy identifiers for active verification.'
        ),
      };
    });
  };

  const handleQueueRoutedTask = (item: ReviewItem, redactionSummary: string) => {
    setState((prev) => ({
      ...prev,
      reviewQueue: [item, ...prev.reviewQueue],
      auditLog: appendAudit(
        prev,
        'AI Draft',
        `Triaged task: ${item.title}`,
        `${redactionSummary} Sent to human review queue (${item.workflow}).`
      ),
    }));
  };

  const handleAddPatient = (
    patient: Patient,
    reviewItem?: ReviewItem,
    redactionNote?: string
  ) => {
    setState((prev) => {
      let nextAudit = appendAudit(
        prev,
        'Record',
        `Registered patient ${patient.mrn}`,
        `${patient.fullName} added via ${patient.source} (${patient.status}).`
      );
      if (redactionNote) {
        nextAudit = [
          {
            id: `aud-${Date.now()}-red`,
            timestamp: new Date().toISOString(),
            actorName: activeStaff.name,
            actorRole: activeStaff.role,
            category: 'Privacy',
            action: 'Redacted intake identifiers',
            detail: redactionNote,
          },
          ...nextAudit,
        ];
      }
      return {
        ...prev,
        patients: [patient, ...prev.patients],
        reviewQueue: reviewItem ? [reviewItem, ...prev.reviewQueue] : prev.reviewQueue,
        auditLog: nextAudit,
      };
    });
  };

  const handleUpdatePatientStatus = (patientId: string, status: Patient['status']) => {
    setState((prev) => {
      const target = prev.patients.find((p) => p.id === patientId);
      return {
        ...prev,
        patients: prev.patients.map((p) => (p.id === patientId ? { ...p, status } : p)),
        auditLog: appendAudit(
          prev,
          'Record',
          `Updated patient status to ${status}`,
          target ? `${target.fullName} (${target.mrn})` : patientId
        ),
      };
    });
  };

  const handleDeletePatient = (patientId: string) => {
    setState((prev) => {
      const target = prev.patients.find((p) => p.id === patientId);
      return {
        ...prev,
        patients: prev.patients.filter((p) => p.id !== patientId),
        auditLog: appendAudit(
          prev,
          'Record',
          'Removed patient record',
          target ? `Removed ${target.fullName} (${target.mrn}) from local workspace.` : patientId
        ),
      };
    });
  };

  const handleAddAppointment = (appointment: Appointment) => {
    setState((prev) => ({
      ...prev,
      appointments: [appointment, ...prev.appointments],
      auditLog: appendAudit(
        prev,
        'Record',
        'Scheduled appointment',
        `${appointment.patientName} — ${appointment.date} ${appointment.time} (${appointment.department}).`
      ),
    }));
  };

  const handleUpdateAppointmentStatus = (id: string, status: Appointment['status']) => {
    setState((prev) => {
      const apt = prev.appointments.find((a) => a.id === id);
      return {
        ...prev,
        appointments: prev.appointments.map((a) => (a.id === id ? { ...a, status } : a)),
        auditLog: appendAudit(
          prev,
          'Record',
          `Updated appointment status to ${status}`,
          apt ? `${apt.patientName} (${apt.date} ${apt.time})` : id
        ),
      };
    });
  };

  const handleQueueReminder = (reminder: ReminderLog, reviewItem?: ReviewItem) => {
    setState((prev) => ({
      ...prev,
      reminders: [reminder, ...prev.reminders],
      appointments: prev.appointments.map((a) =>
        a.id === reminder.appointmentId
          ? {
              ...a,
              reminderStatus:
                reminder.status === 'Approved & Queued'
                  ? 'Approved & Queued'
                  : 'Pending Approval',
            }
          : a
      ),
      reviewQueue: reviewItem ? [reviewItem, ...prev.reviewQueue] : prev.reviewQueue,
      auditLog: appendAudit(
        prev,
        reminder.status === 'Approved & Queued' ? 'Approval' : 'AI Draft',
        reminder.status === 'Approved & Queued'
          ? 'Approved & queued reminder'
          : 'Submitted reminder for approval',
        `${reminder.channel} reminder for ${reminder.patientName}.`
      ),
    }));
  };

  const handleUpdateInsuranceCase = (
    updated: InsuranceCase,
    reviewItem?: ReviewItem,
    redactionNote?: string
  ) => {
    setState((prev) => {
      let nextAudit = appendAudit(
        prev,
        reviewItem ? 'AI Draft' : 'Approval',
        reviewItem ? 'Analyzed insurance documentation' : `Updated insurance case (${updated.status})`,
        `${updated.patientName} — ${updated.serviceType}.`
      );
      if (redactionNote) {
        nextAudit = [
          {
            id: `aud-${Date.now()}-ins`,
            timestamp: new Date().toISOString(),
            actorName: activeStaff.name,
            actorRole: activeStaff.role,
            category: 'Privacy',
            action: 'Redacted insurance case identifiers',
            detail: redactionNote,
          },
          ...nextAudit,
        ];
      }
      return {
        ...prev,
        insuranceCases: prev.insuranceCases.map((c) => (c.id === updated.id ? updated : c)),
        reviewQueue: reviewItem ? [reviewItem, ...prev.reviewQueue] : prev.reviewQueue,
        auditLog: nextAudit,
      };
    });
  };

  const handleUpdateBillingInquiry = (
    updated: BillingInquiry,
    reviewItem?: ReviewItem,
    redactionNote?: string
  ) => {
    setState((prev) => {
      let nextAudit = appendAudit(
        prev,
        reviewItem ? 'AI Draft' : 'Approval',
        reviewItem ? 'Drafted billing response' : `Updated billing inquiry (${updated.status})`,
        `${updated.claimRef} — ${updated.patientName}.`
      );
      if (redactionNote) {
        nextAudit = [
          {
            id: `aud-${Date.now()}-bil`,
            timestamp: new Date().toISOString(),
            actorName: activeStaff.name,
            actorRole: activeStaff.role,
            category: 'Privacy',
            action: 'Redacted billing inquiry identifiers',
            detail: redactionNote,
          },
          ...nextAudit,
        ];
      }
      return {
        ...prev,
        billingInquiries: prev.billingInquiries.map((b) => (b.id === updated.id ? updated : b)),
        reviewQueue: reviewItem ? [reviewItem, ...prev.reviewQueue] : prev.reviewQueue,
        auditLog: nextAudit,
      };
    });
  };

  const handleAddBillingInquiry = (inquiry: BillingInquiry) => {
    setState((prev) => ({
      ...prev,
      billingInquiries: [inquiry, ...prev.billingInquiries],
      auditLog: appendAudit(
        prev,
        'Record',
        'Logged billing inquiry',
        `${inquiry.claimRef} — ${inquiry.patientName} (${inquiry.category}).`
      ),
    }));
  };

  const handleAddDocument = (
    doc: AdminDocument,
    reviewItem: ReviewItem,
    redactionNote?: string
  ) => {
    setState((prev) => {
      let nextAudit = appendAudit(
        prev,
        'AI Draft',
        `Classified document as ${doc.category}`,
        `${doc.fileName} routed to ${doc.routingQueue}.`
      );
      if (redactionNote) {
        nextAudit = [
          {
            id: `aud-${Date.now()}-doc`,
            timestamp: new Date().toISOString(),
            actorName: activeStaff.name,
            actorRole: activeStaff.role,
            category: 'Privacy',
            action: 'Redacted document identifiers',
            detail: redactionNote,
          },
          ...nextAudit,
        ];
      }
      return {
        ...prev,
        documents: [doc, ...prev.documents],
        reviewQueue: [reviewItem, ...prev.reviewQueue],
        auditLog: nextAudit,
      };
    });
  };

  const handleUpdateDocumentStatus = (id: string, status: AdminDocument['status']) => {
    setState((prev) => {
      const target = prev.documents.find((d) => d.id === id);
      return {
        ...prev,
        documents: prev.documents.map((d) => (d.id === id ? { ...d, status } : d)),
        auditLog: appendAudit(
          prev,
          status === 'Filed' ? 'Approval' : 'Record',
          status === 'Filed' ? 'Filed verified document' : `Marked document as ${status}`,
          target ? target.fileName : id
        ),
      };
    });
  };

  const handleApproveReview = (id: string, editedDraft: string, note: string) => {
    setState((prev) => {
      const item = prev.reviewQueue.find((r) => r.id === id);
      if (!item) return prev;

      const updatedQueue = prev.reviewQueue.map((r) =>
        r.id === id
          ? {
              ...r,
              status: 'Approved' as const,
              draftContent: editedDraft,
              decisionNote: note,
              decidedBy: activeStaff.name,
              decidedAt: new Date().toISOString(),
            }
          : r
      );

      let nextPatients = prev.patients;
      let nextReminders = prev.reminders;
      let nextAppointments = prev.appointments;
      let nextInsurance = prev.insuranceCases;
      let nextBilling = prev.billingInquiries;
      let nextDocs = prev.documents;

      if (item.linkedEntityId) {
        if (item.workflow === 'registration') {
          nextPatients = prev.patients.map((p) =>
            p.id === item.linkedEntityId ? { ...p, status: 'Verified' } : p
          );
        } else if (item.workflow === 'reminder') {
          const rem = prev.reminders.find((r) => r.id === item.linkedEntityId);
          nextReminders = prev.reminders.map((r) =>
            r.id === item.linkedEntityId
              ? {
                  ...r,
                  status: 'Approved & Queued',
                  smsDraft: editedDraft,
                  approvedBy: activeStaff.name,
                }
              : r
          );
          if (rem) {
            nextAppointments = prev.appointments.map((a) =>
              a.id === rem.appointmentId ? { ...a, reminderStatus: 'Approved & Queued' } : a
            );
          }
        } else if (item.workflow === 'insurance') {
          nextInsurance = prev.insuranceCases.map((c) =>
            c.id === item.linkedEntityId
              ? { ...c, status: 'Approved', aiDraftResponse: editedDraft }
              : c
          );
        } else if (item.workflow === 'billing') {
          nextBilling = prev.billingInquiries.map((b) =>
            b.id === item.linkedEntityId
              ? { ...b, status: 'Approved', aiDraftResponse: editedDraft }
              : b
          );
        } else if (item.workflow === 'document') {
          nextDocs = prev.documents.map((d) =>
            d.id === item.linkedEntityId ? { ...d, status: 'Filed' } : d
          );
        }
      }

      return {
        ...prev,
        patients: nextPatients,
        reminders: nextReminders,
        appointments: nextAppointments,
        insuranceCases: nextInsurance,
        billingInquiries: nextBilling,
        documents: nextDocs,
        reviewQueue: updatedQueue,
        auditLog: appendAudit(prev, 'Approval', `Approved: ${item.title}`, note),
      };
    });
  };

  const handleRejectReview = (id: string, reason: string) => {
    setState((prev) => {
      const item = prev.reviewQueue.find((r) => r.id === id);
      if (!item) return prev;
      return {
        ...prev,
        reviewQueue: prev.reviewQueue.map((r) =>
          r.id === id
            ? {
                ...r,
                status: 'Rejected',
                decisionNote: reason,
                decidedBy: activeStaff.name,
                decidedAt: new Date().toISOString(),
              }
            : r
        ),
        reminders:
          item.workflow === 'reminder' && item.linkedEntityId
            ? prev.reminders.map((rem) =>
                rem.id === item.linkedEntityId ? { ...rem, status: 'Rejected' } : rem
              )
            : prev.reminders,
        auditLog: appendAudit(prev, 'Approval', `Rejected: ${item.title}`, reason),
      };
    });
  };

  const handleUpdatePrivacy = (patch: Partial<PrivacySettings>) => {
    setState((prev) => {
      const changedKeys = Object.keys(patch).join(', ');
      return {
        ...prev,
        privacy: { ...prev.privacy, ...patch },
        auditLog: appendAudit(
          prev,
          'Privacy',
          'Updated privacy guardrail setting',
          `Changed setting: ${changedKeys}.`
        ),
      };
    });
  };

  const handleExportAudit = (format: 'csv' | 'json') => {
    setState((prev) => ({
      ...prev,
      auditLog: appendAudit(
        prev,
        'Export',
        `Exported audit trail (${format.toUpperCase()})`,
        `Downloaded ${prev.auditLog.length} log entries.`
      ),
    }));
  };

  const handleResetDemoData = () => {
    setState(INITIAL_STATE);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const pendingReviews = state.reviewQueue.filter((r) => r.status === 'Pending');
  const openBilling = state.billingInquiries.filter(
    (b) => b.status === 'Open' || b.status === 'Draft Ready' || b.status === 'Escalated'
  );
  const pendingDocsCount = state.documents.filter((d) => d.status !== 'Filed').length;

  const meta = SECTION_META[activeSection];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        pendingReviewCount={pendingReviews.length}
        staffProfiles={STAFF_PROFILES}
        activeStaff={activeStaff}
        onSelectStaff={setActiveStaffId}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean top workspace header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-white/95 backdrop-blur border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-1 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-xs sm:text-sm font-medium text-slate-500 truncate">
              {meta.breadcrumb}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenNewIntake}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Intake</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1260px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{meta.title}</h1>
            <p className="text-sm text-slate-500 mt-1">{meta.subtitle}</p>
          </div>

          {activeSection === 'overview' && (
            <OverviewView
              patientsCount={state.patients.length}
              appointments={state.appointments}
              openBilling={openBilling}
              pendingDocsCount={pendingDocsCount}
              pendingReviews={pendingReviews}
              recentAuditCount={state.auditLog.length}
              privacy={state.privacy}
              activeStaff={activeStaff}
              onNavigate={setActiveSection}
              onQueueRoutedTask={handleQueueRoutedTask}
              onOpenNewIntake={handleOpenNewIntake}
            />
          )}

          {activeSection === 'patients' && (
            <PatientsView
              patients={state.patients}
              privacy={state.privacy}
              activeStaff={activeStaff}
              intakeModalOpen={intakeModalOpen}
              onSetIntakeModalOpen={setIntakeModalOpen}
              onToggleMask={handleToggleMask}
              onAddPatient={handleAddPatient}
              onUpdatePatientStatus={handleUpdatePatientStatus}
              onDeletePatient={handleDeletePatient}
            />
          )}

          {activeSection === 'appointments' && (
            <AppointmentsView
              appointments={state.appointments}
              patients={state.patients}
              reminders={state.reminders}
              privacy={state.privacy}
              activeStaff={activeStaff}
              onAddAppointment={handleAddAppointment}
              onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
              onQueueReminder={handleQueueReminder}
            />
          )}

          {activeSection === 'billing' && (
            <BillingView
              insuranceCases={state.insuranceCases}
              billingInquiries={state.billingInquiries}
              privacy={state.privacy}
              activeStaff={activeStaff}
              onUpdateInsuranceCase={handleUpdateInsuranceCase}
              onUpdateBillingInquiry={handleUpdateBillingInquiry}
              onAddBillingInquiry={handleAddBillingInquiry}
            />
          )}

          {activeSection === 'documents' && (
            <DocumentsView
              documents={state.documents}
              privacy={state.privacy}
              activeStaff={activeStaff}
              onAddDocument={handleAddDocument}
              onUpdateDocumentStatus={handleUpdateDocumentStatus}
            />
          )}

          {activeSection === 'supervision' && (
            <SupervisionView
              reviewQueue={state.reviewQueue}
              auditLog={state.auditLog}
              privacy={state.privacy}
              activeStaff={activeStaff}
              onApproveReview={handleApproveReview}
              onRejectReview={handleRejectReview}
              onUpdatePrivacy={handleUpdatePrivacy}
              onExportAudit={handleExportAudit}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
