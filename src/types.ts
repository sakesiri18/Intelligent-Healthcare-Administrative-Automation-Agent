export type NavSection =
  | 'overview'
  | 'patients'
  | 'appointments'
  | 'billing'
  | 'documents'
  | 'supervision';

export type StaffRole = 'supervisor' | 'coordinator' | 'billing';

export interface StaffProfile {
  id: string;
  role: StaffRole;
  name: string;
  title: string;
  department: string;
  avatarUrl: string;
  canApproveOutbound: boolean;
  canRevealPii: boolean;
}

export type PatientStatus = 'Verified' | 'Pending Review' | 'Incomplete';

export interface Patient {
  id: string;
  mrn: string;
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  insuranceProvider: string;
  policyNumber: string;
  department: string;
  preferredProvider: string;
  allergiesOrNotes: string;
  status: PatientStatus;
  registeredAt: string;
  source: 'Manual Entry' | 'AI Intake Draft';
}

export type AppointmentStatus = 'Scheduled' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  mrn: string;
  department: string;
  provider: string;
  date: string;
  time: string;
  visitType: 'In-person' | 'Telehealth';
  reason: string;
  status: AppointmentStatus;
  reminderStatus: 'Not Sent' | 'Pending Approval' | 'Approved & Queued';
}

export interface ReminderLog {
  id: string;
  appointmentId: string;
  patientName: string;
  channel: 'SMS' | 'Email' | 'SMS & Email';
  smsDraft: string;
  emailSubject: string;
  emailBody: string;
  status: 'Pending Approval' | 'Approved & Queued' | 'Rejected';
  createdAt: string;
  approvedBy?: string;
}

export type InsuranceStatus =
  | 'Needs Verification'
  | 'Draft Ready'
  | 'Approved'
  | 'Action Required';

export interface InsuranceCase {
  id: string;
  patientId: string;
  patientName: string;
  payer: string;
  policyNumber: string;
  serviceType: string;
  dueDate: string;
  status: InsuranceStatus;
  notes: string;
  missingDocuments: string[];
  aiSummary?: string;
  aiSteps?: string[];
  aiDraftResponse?: string;
  riskLevel?: 'Low' | 'Medium' | 'High';
}

export type BillingStatus = 'Open' | 'Draft Ready' | 'Approved' | 'Resolved' | 'Escalated';

export interface BillingInquiry {
  id: string;
  claimRef: string;
  patientName: string;
  category: 'Statement Question' | 'Copay Dispute' | 'Claim Denial' | 'Payment Plan';
  amount: number;
  receivedDate: string;
  subject: string;
  details: string;
  status: BillingStatus;
  aiSummary?: string;
  aiSteps?: string[];
  aiDraftResponse?: string;
  missingDocuments?: string[];
  riskLevel?: 'Low' | 'Medium' | 'High';
}

export type DocCategory =
  | 'Referral'
  | 'Insurance Card'
  | 'Prior Auth'
  | 'Consent Form'
  | 'Lab Requisition'
  | 'Billing Notice'
  | 'Other';

export interface AdminDocument {
  id: string;
  fileName: string;
  uploadedAt: string;
  category: DocCategory;
  routingQueue: string;
  patientHint: string;
  documentDate: string;
  summary: string;
  sensitivityLevel: 'Standard' | 'Confidential' | 'Restricted';
  keyFields: Array<{ label: string; value: string }>;
  missingItems: string[];
  status: 'Pending Review' | 'Filed' | 'Flagged';
  reviewNote: string;
  sourcePreview?: string;
}

export type ReviewWorkflow =
  | 'registration'
  | 'appointment'
  | 'reminder'
  | 'insurance'
  | 'billing'
  | 'document';

export interface ReviewItem {
  id: string;
  workflow: ReviewWorkflow;
  title: string;
  subtitle: string;
  priority: 'Low' | 'Normal' | 'High';
  summary: string;
  proposedAction: string;
  draftContent: string;
  checklist: string[];
  createdAt: string;
  createdBy: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  redactionCount: number;
  linkedEntityId?: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: StaffRole;
  category: 'Privacy' | 'AI Draft' | 'Approval' | 'Record' | 'Export';
  action: string;
  detail: string;
}

export interface PrivacySettings {
  maskIdentifiersInUi: boolean;
  redactBeforeAi: boolean;
  requireSupervisorApproval: boolean;
  minimumNecessaryReminders: boolean;
}

export interface MediAdminState {
  patients: Patient[];
  appointments: Appointment[];
  reminders: ReminderLog[];
  insuranceCases: InsuranceCase[];
  billingInquiries: BillingInquiry[];
  documents: AdminDocument[];
  reviewQueue: ReviewItem[];
  auditLog: AuditEvent[];
  privacy: PrivacySettings;
}
