import { useState } from 'react';
import { ArrowRight, Loader2, Shield, Send } from 'lucide-react';
import type {
  Appointment,
  BillingInquiry,
  NavSection,
  PrivacySettings,
  ReviewItem,
  StaffProfile,
} from '../types';
import { apiRouteTask } from '../lib/api';
import { formatTimeAgo, previewRedaction } from '../lib/privacy';
import { getStatusTone, StatusText } from './StatusText';

interface OverviewViewProps {
  patientsCount: number;
  appointments: Appointment[];
  openBilling: BillingInquiry[];
  pendingDocsCount: number;
  pendingReviews: ReviewItem[];
  recentAuditCount: number;
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  onNavigate: (section: NavSection) => void;
  onQueueRoutedTask: (item: ReviewItem, redactionSummary: string) => void;
  onOpenNewIntake: () => void;
}

const SAMPLE_PROMPTS = [
  'Patient called (415) 555-0188 asking to move her Thursday Cardiology visit to next Tuesday morning and confirm copay. Email: j.park@example.org',
  'Received Aetna prior authorization notice for Policy #AET-8841022 requesting updated PT progress notes before Friday.',
  'Billing message from patient requesting itemized statement for $240 lab fee and payment plan options.',
];

export function OverviewView({
  patientsCount,
  appointments,
  openBilling,
  pendingDocsCount,
  pendingReviews,
  recentAuditCount,
  privacy,
  activeStaff,
  onNavigate,
  onQueueRoutedTask,
  onOpenNewIntake,
}: OverviewViewProps) {
  const [noteInput, setNoteInput] = useState('');
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [queuedConfirmation, setQueuedConfirmation] = useState<string | null>(null);

  const redactionPreview = previewRedaction(noteInput, privacy.redactBeforeAi);

  const todayAppointments = appointments.filter((a) => a.date === '2026-12-23' && a.status !== 'Cancelled');
  const nextSchedule = todayAppointments.length > 0 ? todayAppointments : appointments.slice(0, 4);

  const handleRouteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setRouting(true);
    setRouteError(null);
    setQueuedConfirmation(null);

    try {
      const response = await apiRouteTask({
        text: noteInput.trim(),
        redactPii: privacy.redactBeforeAi,
      });

      const newItem: ReviewItem = {
        id: `rev-${Date.now()}`,
        workflow: response.task.workflow,
        title: response.task.title,
        subtitle: `AI Triage · ${response.privacy.redactionCount} redacted identifier${
          response.privacy.redactionCount === 1 ? '' : 's'
        }`,
        priority: response.task.priority,
        summary: response.task.summary,
        proposedAction: response.task.proposedAction,
        draftContent: response.task.draftContent,
        checklist: response.task.checklist,
        createdAt: new Date().toISOString(),
        createdBy: activeStaff.name,
        status: 'Pending',
        redactionCount: response.privacy.redactionCount,
      };

      const redactionSummary =
        response.privacy.redactionCount > 0
          ? `Masked ${response.privacy.redactionCount} identifier(s): ${(
              response.privacy.redactedTypes || []
            ).join(', ')}`
          : 'No sensitive identifiers detected';

      onQueueRoutedTask(newItem, redactionSummary);
      setQueuedConfirmation(`Added "${response.task.title}" to the human review queue.`);
      setNoteInput('');
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'Unable to coordinate this task right now.');
    } finally {
      setRouting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hairline KPI Strip */}
      <section aria-label="Operational summary" className="grid grid-cols-2 lg:grid-cols-4 border-y border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => onNavigate('supervision')}
          className="text-left px-5 py-4 border-b lg:border-b-0 border-r border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Pending approvals</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {pendingReviews.length}
            </span>
            <span className="text-xs text-amber-700 font-medium">Human review</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('appointments')}
          className="text-left px-5 py-4 border-b lg:border-b-0 lg:border-r border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Appointments today</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {todayAppointments.length}
            </span>
            <span className="text-xs text-slate-500">of {appointments.length} upcoming</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="text-left px-5 py-4 border-r border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Open billing inquiries</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {openBilling.length}
            </span>
            <span className="text-xs text-slate-500">Awaiting reply</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('documents')}
          className="text-left px-5 py-4 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Documents to file</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {pendingDocsCount}
            </span>
            <span className="text-xs text-slate-500">{patientsCount} active patients</span>
          </div>
        </button>
      </section>

      {/* AI Administrative Coordinator Console */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Coordinate an administrative task</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste a phone note, fax summary, or patient message. Drafts go to the review queue before any action is released.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-teal-800 shrink-0">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {privacy.redactBeforeAi ? 'Auto-redaction active' : 'Auto-redaction paused'}
            </span>
          </div>
        </div>

        <form onSubmit={handleRouteTask} className="mt-4 space-y-3">
          <textarea
            value={noteInput}
            onChange={(e) => {
              setNoteInput(e.target.value);
              if (queuedConfirmation) setQueuedConfirmation(null);
            }}
            rows={3}
            placeholder="Example: Patient called (415) 555-0188 requesting an itemized statement for her lab balance and asking to confirm next week's follow-up..."
            className="w-full px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700 resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Try sample:</span>
              {['Reschedule call', 'Prior auth fax', 'Billing request'].map((label, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setNoteInput(SAMPLE_PROMPTS[idx])}
                  className="text-slate-700 underline underline-offset-2 decoration-slate-300 hover:decoration-teal-700 hover:text-teal-800 cursor-pointer whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={routing || !noteInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {routing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Preparing draft…</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Draft & Route to Review</span>
                </>
              )}
            </button>
          </div>

          {noteInput.trim() && privacy.redactBeforeAi && redactionPreview.count > 0 && (
            <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
              <span className="font-medium text-teal-800">Privacy mask preview:</span>{' '}
              {redactionPreview.count} identifier{redactionPreview.count === 1 ? '' : 's'} will be replaced with placeholders ({redactionPreview.labels.join(', ')}) before reaching the AI service.
            </div>
          )}

          {routeError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              {routeError}
            </div>
          )}

          {queuedConfirmation && (
            <div className="flex items-center justify-between gap-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
              <span>{queuedConfirmation}</span>
              <button
                type="button"
                onClick={() => onNavigate('supervision')}
                className="font-semibold underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Open Review Queue
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Two-column operational lists */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
        <section className="xl:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Human supervision queue</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                AI-prepared drafts awaiting verification before release
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('supervision')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {pendingReviews.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              All drafted items have been reviewed. New AI drafts will appear here automatically.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {pendingReviews.slice(0, 5).map((item) => (
                <li key={item.id} className="px-5 py-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigate('supervision')}
                        className="text-left text-sm font-semibold text-slate-900 hover:text-teal-800 cursor-pointer"
                      >
                        {item.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="capitalize">{item.workflow}</span>
                        <span aria-hidden="true">·</span>
                        <span>Prepared by {item.createdBy}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatTimeAgo(item.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{item.summary}</p>
                    </div>
                    <StatusText label={`${item.priority} priority`} tone={getStatusTone(item.priority)} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Today&apos;s schedule</h2>
              <p className="text-xs text-slate-500 mt-0.5">Harborview Outpatient Clinic</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
            >
              <span>Schedule</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <ul className="divide-y divide-slate-100">
            {nextSchedule.map((apt) => (
              <li key={apt.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 shrink-0">
                      {apt.time}
                    </span>
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {apt.patientName}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 truncate">
                    {apt.department} · {apt.visitType}
                  </div>
                </div>
                <StatusText label={apt.status} tone={getStatusTone(apt.status)} />
              </li>
            ))}
          </ul>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="tabular-nums">{recentAuditCount} logged events</span>
            <button
              type="button"
              onClick={onOpenNewIntake}
              className="font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
            >
              Register new patient
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
