import { useState } from 'react';
import { CalendarPlus, Loader2, MessageSquareText } from 'lucide-react';
import type {
  Appointment,
  Patient,
  PrivacySettings,
  ReminderLog,
  ReviewItem,
  StaffProfile,
} from '../types';
import { apiDraftReminder } from '../lib/api';
import { Modal } from './Modal';
import { getStatusTone, StatusText } from './StatusText';

interface AppointmentsViewProps {
  appointments: Appointment[];
  patients: Patient[];
  reminders: ReminderLog[];
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  onAddAppointment: (appointment: Appointment) => void;
  onUpdateAppointmentStatus: (id: string, status: Appointment['status']) => void;
  onQueueReminder: (reminder: ReminderLog, reviewItem?: ReviewItem) => void;
}

export function AppointmentsView({
  appointments,
  patients,
  reminders,
  privacy,
  activeStaff,
  onAddAppointment,
  onUpdateAppointmentStatus,
  onQueueReminder,
}: AppointmentsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | Appointment['status']>('All');
  const [newOpen, setNewOpen] = useState(false);
  const [activeApt, setActiveApt] = useState<Appointment | null>(null);

  // Reminder composer state
  const [channel, setChannel] = useState<'SMS' | 'Email' | 'SMS & Email'>('SMS & Email');
  const [prepNotes, setPrepNotes] = useState(
    'Arrive 15 minutes early with photo ID and insurance card.'
  );
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftedSms, setDraftedSms] = useState('');
  const [draftedSubject, setDraftedSubject] = useState('');
  const [draftedBody, setDraftedBody] = useState('');
  const [privacyCheckNote, setPrivacyCheckNote] = useState('');

  // New appointment state
  const [aptForm, setAptForm] = useState({
    patientId: patients[0]?.id || '',
    department: 'Primary Care',
    provider: 'Dr. Maya Patel',
    date: '2026-12-26',
    time: '10:00 AM',
    visitType: 'In-person' as Appointment['visitType'],
    reason: '',
  });

  const filtered = appointments.filter(
    (a) => statusFilter === 'All' || a.status === statusFilter
  );

  const openReminderModal = (apt: Appointment) => {
    setActiveApt(apt);
    setDraftedSms('');
    setDraftedSubject('');
    setDraftedBody('');
    setPrivacyCheckNote('');
    setDraftError(null);
  };

  const handleGenerateReminder = async () => {
    if (!activeApt) return;
    setDrafting(true);
    setDraftError(null);
    try {
      const { reminder } = await apiDraftReminder({
        patientFirstName: activeApt.patientName.split(' ')[0] || 'Patient',
        department: activeApt.department,
        provider: activeApt.provider,
        date: activeApt.date,
        time: activeApt.time,
        visitType: activeApt.visitType,
        prepNotes,
        channel,
        includeClinicalDetail: !privacy.minimumNecessaryReminders,
      });
      setDraftedSms(reminder.smsDraft);
      setDraftedSubject(reminder.emailSubject);
      setDraftedBody(reminder.emailBody);
      setPrivacyCheckNote(reminder.privacyCheckNote);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Unable to draft reminder.');
    } finally {
      setDrafting(false);
    }
  };

  const handleSubmitReminder = () => {
    if (!activeApt || !draftedSms.trim()) return;
    const needsApproval = privacy.requireSupervisorApproval && !activeStaff.canApproveOutbound;
    const rem: ReminderLog = {
      id: `rem-${Date.now()}`,
      appointmentId: activeApt.id,
      patientName: activeApt.patientName,
      channel,
      smsDraft: draftedSms.trim(),
      emailSubject: draftedSubject.trim(),
      emailBody: draftedBody.trim(),
      status: needsApproval ? 'Pending Approval' : 'Approved & Queued',
      createdAt: new Date().toISOString(),
      approvedBy: needsApproval ? undefined : activeStaff.name,
    };

    const reviewItem: ReviewItem | undefined = needsApproval
      ? {
          id: `rev-${Date.now()}`,
          workflow: 'reminder',
          title: `Approve ${channel} reminder for ${activeApt.patientName}`,
          subtitle: `${activeApt.date} at ${activeApt.time} · ${activeApt.department}`,
          priority: 'Normal',
          summary: privacyCheckNote || 'Minimum-necessary reminder drafted for human approval.',
          proposedAction: `Release outbound ${channel} reminder for ${activeApt.mrn}.`,
          draftContent: draftedSms.trim(),
          checklist: [
            'Verify date and time match schedule',
            'Confirm no sensitive clinical details appear in SMS',
          ],
          createdAt: new Date().toISOString(),
          createdBy: activeStaff.name,
          status: 'Pending',
          redactionCount: 0,
          linkedEntityId: rem.id,
        }
      : undefined;

    onQueueReminder(rem, reviewItem);
    setActiveApt(null);
  };

  const handleCreateAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    const patient = patients.find((p) => p.id === aptForm.patientId) || patients[0];
    if (!patient) return;
    const next: Appointment = {
      id: `apt-${Date.now()}`,
      patientId: patient.id,
      patientName: patient.fullName,
      mrn: patient.mrn,
      department: aptForm.department,
      provider: aptForm.provider,
      date: aptForm.date,
      time: aptForm.time,
      visitType: aptForm.visitType,
      reason: aptForm.reason.trim() || 'General administrative follow-up',
      status: 'Scheduled',
      reminderStatus: 'Not Sent',
    };
    onAddAppointment(next);
    setNewOpen(false);
    setAptForm({ ...aptForm, reason: '' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit overflow-x-auto"
          role="tablist"
          aria-label="Filter appointments by status"
        >
          {(['All', 'Scheduled', 'Confirmed', 'Completed', 'Cancelled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setNewOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer whitespace-nowrap w-fit"
        >
          <CalendarPlus className="h-3.5 w-3.5" />
          <span>Schedule Visit</span>
        </button>
      </div>

      {/* Appointments Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="px-4 py-3 whitespace-nowrap">Date & Time</th>
                <th className="px-4 py-3 whitespace-nowrap">Patient</th>
                <th className="px-4 py-3 whitespace-nowrap">Department / Provider</th>
                <th className="px-4 py-3 whitespace-nowrap">Format</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 whitespace-nowrap">Reminder</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No appointments found for this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((apt) => (
                  <tr key={apt.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                      <div>{apt.date}</div>
                      <div className="text-slate-500">{apt.time}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{apt.patientName}</div>
                      <div className="font-mono text-xs text-slate-500">{apt.mrn}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="text-slate-900 font-medium">{apt.department}</div>
                      <div className="text-slate-500">{apt.provider}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {apt.visitType}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <label className="sr-only" htmlFor={`apt-status-${apt.id}`}>
                        Status for {apt.patientName}
                      </label>
                      <select
                        id={`apt-status-${apt.id}`}
                        value={apt.status}
                        onChange={(e) =>
                          onUpdateAppointmentStatus(apt.id, e.target.value as Appointment['status'])
                        }
                        className="h-7 px-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded text-slate-700 cursor-pointer"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusText
                        label={apt.reminderStatus}
                        tone={
                          apt.reminderStatus === 'Approved & Queued'
                            ? 'positive'
                            : apt.reminderStatus === 'Pending Approval'
                              ? 'warning'
                              : 'neutral'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openReminderModal(apt)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                        <span>Draft Reminder</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reminder Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Reminder queue & history</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Outbound reminders adhere to minimum-necessary privacy guidelines
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          {reminders.map((rem) => (
            <li key={rem.id} className="px-5 py-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-900">{rem.patientName}</span>
                  <span className="mx-2 text-slate-300">·</span>
                  <span>{rem.channel}</span>
                  {rem.approvedBy && (
                    <>
                      <span className="mx-2 text-slate-300">·</span>
                      <span>Approved by {rem.approvedBy}</span>
                    </>
                  )}
                </div>
                <StatusText label={rem.status} tone={getStatusTone(rem.status)} />
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{rem.smsDraft}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* AI Reminder Composer Modal */}
      <Modal
        open={Boolean(activeApt)}
        onClose={() => setActiveApt(null)}
        title="Draft appointment reminder"
        subtitle={
          activeApt
            ? `${activeApt.patientName} · ${activeApt.date} at ${activeApt.time} · ${activeApt.department}`
            : undefined
        }
      >
        {activeApt && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Delivery channel</span>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as typeof channel)}
                  className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
                >
                  <option value="SMS & Email">SMS & Email</option>
                  <option value="SMS">SMS only</option>
                  <option value="Email">Email only</option>
                </select>
              </label>
              <div className="flex flex-col justify-end text-xs text-slate-600 pb-2">
                <span>
                  {privacy.minimumNecessaryReminders
                    ? 'Minimum-necessary mode: sensitive clinical terms omitted.'
                    : 'Standard mode: includes administrative prep details.'}
                </span>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Administrative check-in note</span>
              <input
                type="text"
                value={prepNotes}
                onChange={(e) => setPrepNotes(e.target.value)}
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              />
            </label>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={drafting}
                onClick={handleGenerateReminder}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer"
              >
                {drafting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Drafting…</span>
                  </>
                ) : (
                  <span>Generate Privacy-Safe Draft</span>
                )}
              </button>
            </div>

            {draftError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {draftError}
              </div>
            )}

            {draftedSms && (
              <div className="space-y-3 pt-3 border-t border-slate-200">
                {privacyCheckNote && (
                  <p className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-3 py-2">
                    {privacyCheckNote}
                  </p>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    SMS message ({draftedSms.length} chars)
                  </span>
                  <textarea
                    rows={3}
                    value={draftedSms}
                    onChange={(e) => setDraftedSms(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                  />
                </label>

                {channel !== 'SMS' && (
                  <>
                    <label className="block">
                      <span className="text-xs font-medium text-slate-700">Email subject</span>
                      <input
                        type="text"
                        value={draftedSubject}
                        onChange={(e) => setDraftedSubject(e.target.value)}
                        className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-slate-700">Email body</span>
                      <textarea
                        rows={5}
                        value={draftedBody}
                        onChange={(e) => setDraftedBody(e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
                      />
                    </label>
                  </>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveApt(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitReminder}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                  >
                    {privacy.requireSupervisorApproval && !activeStaff.canApproveOutbound
                      ? 'Submit for Supervisor Approval'
                      : 'Approve & Queue Reminder'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Schedule Visit Modal */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Schedule new appointment"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateAppointment} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Patient</span>
            <select
              value={aptForm.patientId}
              onChange={(e) => setAptForm({ ...aptForm, patientId: e.target.value })}
              className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.mrn})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Date</span>
              <input
                required
                type="date"
                value={aptForm.date}
                onChange={(e) => setAptForm({ ...aptForm, date: e.target.value })}
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Time</span>
              <input
                required
                type="text"
                value={aptForm.time}
                onChange={(e) => setAptForm({ ...aptForm, time: e.target.value })}
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Department</span>
              <select
                value={aptForm.department}
                onChange={(e) => setAptForm({ ...aptForm, department: e.target.value })}
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option>Primary Care</option>
                <option>Cardiology</option>
                <option>Orthopedics</option>
                <option>Dermatology</option>
                <option>Neurology</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Format</span>
              <select
                value={aptForm.visitType}
                onChange={(e) =>
                  setAptForm({ ...aptForm, visitType: e.target.value as Appointment['visitType'] })
                }
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              >
                <option value="In-person">In-person</option>
                <option value="Telehealth">Telehealth</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Provider</span>
            <input
              type="text"
              value={aptForm.provider}
              onChange={(e) => setAptForm({ ...aptForm, provider: e.target.value })}
              className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Reason / scheduling note</span>
            <input
              type="text"
              value={aptForm.reason}
              onChange={(e) => setAptForm({ ...aptForm, reason: e.target.value })}
              className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
            >
              Save Appointment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
