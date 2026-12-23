export interface PrivacyMeta {
  redactionApplied: boolean;
  redactionCount: number;
  redactedTypes?: string[];
  sanitizedPreview?: string;
  stateless: boolean;
}

export interface ParsedIntakeDraft {
  fullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  insuranceProvider: string;
  policyNumber: string;
  department: string;
  preferredProvider?: string;
  visitReason: string;
  urgency: 'Routine' | 'Soon' | 'Urgent';
  allergiesOrNotes?: string;
  missingFields: string[];
  reviewFlags: string[];
  summary: string;
}

export interface DraftedReminder {
  smsDraft: string;
  emailSubject: string;
  emailBody: string;
  privacyCheckNote: string;
  checklist: string[];
}

export interface AdminAnalysisResult {
  summary: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  missingDocuments: string[];
  recommendedSteps: string[];
  draftResponse: string;
  escalationNote: string;
}

export interface DocumentClassificationResult {
  category:
    | 'Referral'
    | 'Insurance Card'
    | 'Prior Auth'
    | 'Consent Form'
    | 'Lab Requisition'
    | 'Billing Notice'
    | 'Other';
  routingQueue:
    | 'Intake & Registration'
    | 'Scheduling Team'
    | 'Insurance & Authorizations'
    | 'Billing Desk'
    | 'Records & Compliance';
  summary: string;
  extractedPatientHint: string;
  documentDate: string;
  keyFields: Array<{ label: string; value: string }>;
  missingItems: string[];
  sensitivityLevel: 'Standard' | 'Confidential' | 'Restricted';
  reviewNote: string;
}

export interface RoutedTaskResult {
  title: string;
  workflow: 'registration' | 'appointment' | 'reminder' | 'insurance' | 'billing' | 'document';
  priority: 'Low' | 'Normal' | 'High';
  summary: string;
  proposedAction: string;
  draftContent: string;
  checklist: string[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export function apiParseIntake(payload: {
  text: string;
  redactPii: boolean;
  attachment?: { mimeType: string; data: string; fileName: string };
}) {
  return postJson<{ draft: ParsedIntakeDraft; privacy: PrivacyMeta }>(
    '/api/ai/parse-intake',
    payload
  );
}

export function apiDraftReminder(payload: {
  patientFirstName: string;
  department: string;
  provider: string;
  date: string;
  time: string;
  visitType: string;
  prepNotes?: string;
  channel: string;
  includeClinicalDetail: boolean;
}) {
  return postJson<{ reminder: DraftedReminder; privacy: PrivacyMeta }>(
    '/api/ai/draft-reminder',
    payload
  );
}

export function apiAnalyzeAdminCase(payload: {
  kind: 'Insurance Documentation' | 'Billing Inquiry';
  subject: string;
  details: string;
  payerOrCategory: string;
  amount?: string;
  status: string;
  redactPii: boolean;
}) {
  return postJson<{ analysis: AdminAnalysisResult; privacy: PrivacyMeta }>(
    '/api/ai/analyze-admin',
    payload
  );
}

export function apiClassifyDocument(payload: {
  text: string;
  fileName: string;
  redactPii: boolean;
  attachment?: { mimeType: string; data: string };
}) {
  return postJson<{ classification: DocumentClassificationResult; privacy: PrivacyMeta }>(
    '/api/ai/classify-document',
    payload
  );
}

export function apiRouteTask(payload: { text: string; redactPii: boolean }) {
  return postJson<{ task: RoutedTaskResult; privacy: PrivacyMeta }>('/api/ai/route-task', payload);
}
