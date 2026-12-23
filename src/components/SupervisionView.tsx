import { useState } from 'react';
import { Check, Download, RotateCcw, Search, Shield, X } from 'lucide-react';
import type { AuditEvent, PrivacySettings, ReviewItem, StaffProfile } from '../types';
import { downloadCsv, downloadJson, formatTimeAgo } from '../lib/privacy';
import { getStatusTone, StatusText } from './StatusText';

interface SupervisionViewProps {
  reviewQueue: ReviewItem[];
  auditLog: AuditEvent[];
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  onApproveReview: (id: string, editedDraft: string, note: string) => void;
  onRejectReview: (id: string, reason: string) => void;
  onUpdatePrivacy: (next: Partial<PrivacySettings>) => void;
  onExportAudit: (format: 'csv' | 'json') => void;
  onResetDemoData: () => void;
}

export function SupervisionView({
  reviewQueue,
  auditLog,
  privacy,
  activeStaff,
  onApproveReview,
  onRejectReview,
  onUpdatePrivacy,
  onExportAudit,
  onResetDemoData,
}: SupervisionViewProps) {
  const [tab, setTab] = useState<'approvals' | 'audit'>('approvals');
  const [auditSearch, setAuditSearch] = useState('');
  const [editingDrafts, setEditingDrafts] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  const pendingItems = reviewQueue.filter((item) => item.status === 'Pending');
  const completedItems = reviewQueue.filter((item) => item.status !== 'Pending');

  const filteredAudit = auditLog.filter((entry) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.action.toLowerCase().includes(q) ||
      entry.detail.toLowerCase().includes(q) ||
      entry.actorName.toLowerCase().includes(q) ||
      entry.category.toLowerCase().includes(q)
    );
  });

  const handleExport = (format: 'csv' | 'json') => {
    if (format === 'json') {
      downloadJson('mediadmin_audit_log.json', auditLog);
    } else {
      downloadCsv(
        'mediadmin_audit_log.csv',
        auditLog.map((e) => ({
          timestamp: e.timestamp,
          actor: e.actorName,
          role: e.actorRole,
          category: e.category,
          action: e.action,
          detail: e.detail,
        }))
      );
    }
    onExportAudit(format);
  };

  return (
    <div className="space-y-6">
      {/* Privacy & Supervision Guardrail Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Privacy & supervision controls
            </h2>
          </div>
          <button
            type="button"
            onClick={onResetDemoData}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset sample data</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              key: 'redactBeforeAi' as const,
              title: 'Auto-redact before AI',
              desc: 'Masks SSN, phone, email, and policy numbers before server-side prompts.',
            },
            {
              key: 'maskIdentifiersInUi' as const,
              title: 'Mask identifiers on screen',
              desc: 'Obscures patient contact and policy IDs unless explicitly revealed.',
            },
            {
              key: 'requireSupervisorApproval' as const,
              title: 'Human approval gate',
              desc: 'Holds AI drafts and coordinator actions until Supervisor sign-off.',
            },
            {
              key: 'minimumNecessaryReminders' as const,
              title: 'Minimum-necessary SMS',
              desc: 'Omits diagnoses or clinical details from outbound appointment reminders.',
            },
          ].map((ctrl) => (
            <label
              key={ctrl.key}
              className="flex items-start gap-2.5 cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={privacy[ctrl.key]}
                onChange={(e) => onUpdatePrivacy({ [ctrl.key]: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700 cursor-pointer"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900">{ctrl.title}</span>
                <span className="block text-[11px] text-slate-500 mt-0.5 leading-snug">
                  {ctrl.desc}
                </span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'approvals'}
            onClick={() => setTab('approvals')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              tab === 'approvals' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Pending Approvals ({pendingItems.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audit'}
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Audit Trail ({auditLog.length})
          </button>
        </div>

        {tab === 'audit' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter events…"
                className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>JSON</span>
            </button>
          </div>
        )}
      </div>

      {tab === 'approvals' ? (
        <div className="space-y-4">
          {!activeStaff.canApproveOutbound && (
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5">
              You are signed in as <span className="font-semibold">{activeStaff.name}</span> ({activeStaff.title}). Switch to <span className="font-semibold">Dr. Elena Vance (Supervisor)</span> in the sidebar to approve or reject queued items.
            </div>
          )}

          {pendingItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center text-sm text-slate-500">
              No items awaiting approval right now.
            </div>
          ) : (
            <div className="space-y-4">
              {pendingItems.map((item) => {
                const draftVal = editingDrafts[item.id] ?? item.draftContent;
                const noteVal = decisionNotes[item.id] ?? '';
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {item.subtitle} · Prepared by {item.createdBy} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatTimeAgo(item.createdAt)}
                          </span>
                        </p>
                      </div>
                      <StatusText
                        label={`${item.priority} priority`}
                        tone={getStatusTone(item.priority)}
                      />
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">{item.summary}</p>

                    {item.checklist.length > 0 && (
                      <ul className="list-disc list-inside text-xs text-slate-600 space-y-0.5">
                        {item.checklist.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                    )}

                    <label className="block">
                      <span className="text-xs font-medium text-slate-600">
                        Draft content (editable before sign-off)
                      </span>
                      <textarea
                        rows={3}
                        value={draftVal}
                        onChange={(e) =>
                          setEditingDrafts({ ...editingDrafts, [item.id]: e.target.value })
                        }
                        disabled={!activeStaff.canApproveOutbound}
                        className="mt-1 w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-700/20 disabled:opacity-75"
                      />
                    </label>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={noteVal}
                        onChange={(e) =>
                          setDecisionNotes({ ...decisionNotes, [item.id]: e.target.value })
                        }
                        placeholder="Optional supervisor note or rejection reason…"
                        disabled={!activeStaff.canApproveOutbound}
                        className="flex-1 h-8 px-3 text-xs bg-white border border-slate-200 rounded-md disabled:bg-slate-50"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!activeStaff.canApproveOutbound}
                          onClick={() => onRejectReview(item.id, noteVal || 'Returned for edits')}
                          className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-md cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={!activeStaff.canApproveOutbound}
                          onClick={() => onApproveReview(item.id, draftVal, noteVal || 'Approved after verification')}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve & Release</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {completedItems.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
                Recent decisions ({completedItems.length})
              </div>
              <ul className="divide-y divide-slate-100">
                {completedItems.slice(0, 6).map((item) => (
                  <li key={item.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900">{item.title}</span>
                      <span className="text-slate-500 ml-2">
                        · {item.decidedBy} {item.decisionNote ? `(${item.decisionNote})` : ''}
                      </span>
                    </div>
                    <StatusText label={item.status} tone={getStatusTone(item.status)} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="px-4 py-3 whitespace-nowrap">Timestamp</th>
                  <th className="px-4 py-3 whitespace-nowrap">Staff Actor</th>
                  <th className="px-4 py-3 whitespace-nowrap">Category</th>
                  <th className="px-4 py-3 whitespace-nowrap">Action</th>
                  <th className="px-4 py-3 whitespace-nowrap">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAudit.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No audit entries match your search.
                    </td>
                  </tr>
                ) : (
                  filteredAudit.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatTimeAgo(entry.timestamp)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-slate-900">{entry.actorName}</span>
                        <span className="text-slate-500 ml-1 capitalize">({entry.actorRole})</span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {entry.category}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{entry.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
