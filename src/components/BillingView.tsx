import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import type {
  BillingInquiry,
  InsuranceCase,
  PrivacySettings,
  ReviewItem,
  StaffProfile,
} from '../types';
import { apiAnalyzeAdminCase } from '../lib/api';
import { formatCurrency, maskPolicy } from '../lib/privacy';
import { Modal } from './Modal';
import { getStatusTone, StatusText } from './StatusText';

interface BillingViewProps {
  insuranceCases: InsuranceCase[];
  billingInquiries: BillingInquiry[];
  privacy: PrivacySettings;
  activeStaff: StaffProfile;
  onUpdateInsuranceCase: (updated: InsuranceCase, reviewItem?: ReviewItem, redactionNote?: string) => void;
  onUpdateBillingInquiry: (updated: BillingInquiry, reviewItem?: ReviewItem, redactionNote?: string) => void;
  onAddBillingInquiry: (inquiry: BillingInquiry) => void;
}

export function BillingView({
  insuranceCases,
  billingInquiries,
  privacy,
  activeStaff,
  onUpdateInsuranceCase,
  onUpdateBillingInquiry,
  onAddBillingInquiry,
}: BillingViewProps) {
  const [subTab, setSubTab] = useState<'insurance' | 'billing'>('insurance');
  const [selectedInsId, setSelectedInsId] = useState<string>(insuranceCases[0]?.id || '');
  const [selectedBillId, setSelectedBillId] = useState<string>(billingInquiries[0]?.id || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newBillOpen, setNewBillOpen] = useState(false);
  const [billForm, setBillForm] = useState({
    patientName: '',
    category: 'Statement Question' as BillingInquiry['category'],
    amount: '',
    subject: '',
    details: '',
  });

  const activeIns = insuranceCases.find((c) => c.id === selectedInsId) || insuranceCases[0] || null;
  const activeBill =
    billingInquiries.find((b) => b.id === selectedBillId) || billingInquiries[0] || null;

  const handleAnalyzeInsurance = async (item: InsuranceCase) => {
    setAnalyzing(true);
    setError(null);
    try {
      const { analysis, privacy: pMeta } = await apiAnalyzeAdminCase({
        kind: 'Insurance Documentation',
        subject: item.serviceType,
        details: `${item.notes} Missing docs: ${item.missingDocuments.join(', ') || 'None noted'}.`,
        payerOrCategory: `${item.payer} Policy #${item.policyNumber}`,
        status: item.status,
        redactPii: privacy.redactBeforeAi,
      });

      const needsApproval = privacy.requireSupervisorApproval && !activeStaff.canApproveOutbound;
      const updated: InsuranceCase = {
        ...item,
        status: needsApproval ? 'Draft Ready' : item.status,
        aiSummary: analysis.summary,
        aiSteps: analysis.recommendedSteps,
        aiDraftResponse: analysis.draftResponse,
        missingDocuments: analysis.missingDocuments,
        riskLevel: analysis.riskLevel,
      };

      const reviewItem: ReviewItem = {
        id: `rev-${Date.now()}`,
        workflow: 'insurance',
        title: `Review insurance response: ${item.patientName}`,
        subtitle: `${item.payer} · ${item.serviceType}`,
        priority: analysis.riskLevel === 'High' ? 'High' : 'Normal',
        summary: analysis.summary,
        proposedAction: analysis.escalationNote || 'Send payer follow-up documentation.',
        draftContent: analysis.draftResponse,
        checklist: analysis.recommendedSteps,
        createdAt: new Date().toISOString(),
        createdBy: activeStaff.name,
        status: 'Pending',
        redactionCount: pMeta.redactionCount,
        linkedEntityId: item.id,
      };

      onUpdateInsuranceCase(
        updated,
        reviewItem,
        pMeta.redactionCount > 0
          ? `Masked ${pMeta.redactionCount} identifiers during insurance case review.`
          : undefined
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze insurance case.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeBilling = async (item: BillingInquiry) => {
    setAnalyzing(true);
    setError(null);
    try {
      const { analysis, privacy: pMeta } = await apiAnalyzeAdminCase({
        kind: 'Billing Inquiry',
        subject: item.subject,
        details: item.details,
        payerOrCategory: `${item.category} (${item.claimRef})`,
        amount: formatCurrency(item.amount),
        status: item.status,
        redactPii: privacy.redactBeforeAi,
      });

      const updated: BillingInquiry = {
        ...item,
        status: 'Draft Ready',
        aiSummary: analysis.summary,
        aiSteps: analysis.recommendedSteps,
        aiDraftResponse: analysis.draftResponse,
        missingDocuments: analysis.missingDocuments,
        riskLevel: analysis.riskLevel,
      };

      const reviewItem: ReviewItem = {
        id: `rev-${Date.now()}`,
        workflow: 'billing',
        title: `Approve billing reply: ${item.claimRef}`,
        subtitle: `${item.patientName} · ${formatCurrency(item.amount)}`,
        priority: analysis.riskLevel === 'High' ? 'High' : 'Normal',
        summary: analysis.summary,
        proposedAction: analysis.escalationNote || 'Send patient billing response.',
        draftContent: analysis.draftResponse,
        checklist: analysis.recommendedSteps,
        createdAt: new Date().toISOString(),
        createdBy: activeStaff.name,
        status: 'Pending',
        redactionCount: pMeta.redactionCount,
        linkedEntityId: item.id,
      };

      onUpdateBillingInquiry(
        updated,
        reviewItem,
        pMeta.redactionCount > 0
          ? `Masked ${pMeta.redactionCount} identifiers during billing inquiry analysis.`
          : undefined
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze billing inquiry.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCreateBilling = (e: React.FormEvent) => {
    e.preventDefault();
    if (!billForm.patientName.trim() || !billForm.subject.trim()) return;
    const item: BillingInquiry = {
      id: `bil-${Date.now()}`,
      claimRef: `CLM-2026-${Math.floor(8900 + Math.random() * 900)}`,
      patientName: billForm.patientName.trim(),
      category: billForm.category,
      amount: Number(billForm.amount) || 0,
      receivedDate: new Date().toISOString().slice(0, 10),
      subject: billForm.subject.trim(),
      details: billForm.details.trim() || billForm.subject.trim(),
      status: 'Open',
    };
    onAddBillingInquiry(item);
    setSelectedBillId(item.id);
    setSubTab('billing');
    setNewBillOpen(false);
    setBillForm({
      patientName: '',
      category: 'Statement Question',
      amount: '',
      subject: '',
      details: '',
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md w-fit" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'insurance'}
            onClick={() => {
              setSubTab('insurance');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              subTab === 'insurance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Insurance Documentation ({insuranceCases.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'billing'}
            onClick={() => {
              setSubTab('billing');
              setError(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              subTab === 'billing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Billing Inquiries ({billingInquiries.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setNewBillOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer whitespace-nowrap w-fit"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Log Billing Inquiry</span>
        </button>
      </div>

      {subTab === 'insurance' ? (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
            {insuranceCases.map((item) => {
              const selected = activeIns?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedInsId(item.id);
                    setError(null);
                  }}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    selected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.patientName}</span>
                    <StatusText label={item.status} tone={getStatusTone(item.status)} />
                  </div>
                  <div className="mt-1 text-xs text-slate-700">{item.serviceType}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    {item.payer} · Due <span className="font-mono tabular-nums">{item.dueDate}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            {activeIns ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{activeIns.serviceType}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeIns.patientName} · {activeIns.payer} · Policy{' '}
                      <span className="font-mono tabular-nums">
                        {maskPolicy(activeIns.policyNumber, privacy.maskIdentifiersInUi)}
                      </span>
                    </p>
                  </div>
                  <StatusText label={activeIns.status} tone={getStatusTone(activeIns.status)} />
                </div>

                <div className="space-y-2 text-sm text-slate-700">
                  <div className="text-xs font-semibold text-slate-500">Coordinator notes</div>
                  <p className="leading-relaxed">{activeIns.notes}</p>
                </div>

                {activeIns.missingDocuments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-amber-800">Missing documentation</div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-slate-700">
                      {activeIns.missingDocuments.map((doc) => (
                        <li key={doc}>{doc}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => handleAnalyzeInsurance(activeIns)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Running AI pre-check…</span>
                      </>
                    ) : (
                      <span>Run AI Pre-Check & Draft Reply</span>
                    )}
                  </button>

                  {activeStaff.canApproveOutbound && activeIns.status !== 'Approved' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateInsuranceCase({ ...activeIns, status: 'Approved' })
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      Approve Verification
                    </button>
                  )}
                </div>

                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    {error}
                  </div>
                )}

                {activeIns.aiDraftResponse && (
                  <div className="pt-4 border-t border-slate-200 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-900">
                        AI-prepared draft (queued for supervision)
                      </h3>
                      {activeIns.riskLevel && (
                        <StatusText
                          label={`${activeIns.riskLevel} risk`}
                          tone={getStatusTone(activeIns.riskLevel)}
                        />
                      )}
                    </div>
                    {activeIns.aiSummary && (
                      <p className="text-xs text-slate-600 leading-relaxed">{activeIns.aiSummary}</p>
                    )}
                    {activeIns.aiSteps && activeIns.aiSteps.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-slate-500 mb-1">Recommended steps</div>
                        <ul className="list-decimal list-inside space-y-1 text-xs text-slate-700">
                          {activeIns.aiSteps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-medium text-slate-500 mb-1">Draft payer / patient message</div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3.5 leading-relaxed">
                        {activeIns.aiDraftResponse}
                      </pre>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-slate-500">Select an insurance case to inspect.</div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6 items-start">
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden">
            {billingInquiries.map((item) => {
              const selected = activeBill?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedBillId(item.id);
                    setError(null);
                  }}
                  className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                    selected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs tabular-nums text-slate-600">{item.claimRef}</span>
                    <StatusText label={item.status} tone={getStatusTone(item.status)} />
                  </div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">{item.patientName}</div>
                  <div className="mt-0.5 text-xs text-slate-600 line-clamp-1">{item.subject}</div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{item.category}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {formatCurrency(item.amount)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            {activeBill ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{activeBill.subject}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeBill.patientName} · <span className="font-mono">{activeBill.claimRef}</span> ·{' '}
                      {activeBill.category} ·{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-800">
                        {formatCurrency(activeBill.amount)}
                      </span>
                    </p>
                  </div>
                  <StatusText label={activeBill.status} tone={getStatusTone(activeBill.status)} />
                </div>

                <div className="space-y-2 text-sm text-slate-700">
                  <div className="text-xs font-semibold text-slate-500">Inquiry details</div>
                  <p className="leading-relaxed">{activeBill.details}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => handleAnalyzeBilling(activeBill)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md cursor-pointer"
                  >
                    {analyzing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Drafting response…</span>
                      </>
                    ) : (
                      <span>Analyze & Draft Patient Reply</span>
                    )}
                  </button>

                  {activeStaff.canApproveOutbound && activeBill.status !== 'Resolved' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBillingInquiry({ ...activeBill, status: 'Resolved' })
                      }
                      className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      Approve & Mark Resolved
                    </button>
                  )}
                </div>

                {error && (
                  <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                    {error}
                  </div>
                )}

                {activeBill.aiDraftResponse && (
                  <div className="pt-4 border-t border-slate-200 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Draft billing response (awaiting review)
                      </h3>
                      {activeBill.riskLevel && (
                        <StatusText
                          label={`${activeBill.riskLevel} risk`}
                          tone={getStatusTone(activeBill.riskLevel)}
                        />
                      )}
                    </div>
                    {activeBill.aiSummary && (
                      <p className="text-xs text-slate-600 leading-relaxed">{activeBill.aiSummary}</p>
                    )}
                    {activeBill.aiSteps && activeBill.aiSteps.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-slate-500 mb-1">Verification checklist</div>
                        <ul className="list-decimal list-inside space-y-1 text-xs text-slate-700">
                          {activeBill.aiSteps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-medium text-slate-500 mb-1">Proposed reply</div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3.5 leading-relaxed">
                        {activeBill.aiDraftResponse}
                      </pre>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-slate-500">Select a billing inquiry to inspect.</div>
            )}
          </div>
        </div>
      )}

      {/* Log Billing Inquiry Modal */}
      <Modal
        open={newBillOpen}
        onClose={() => setNewBillOpen(false)}
        title="Log billing inquiry"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateBilling} className="space-y-4">
          <div className="grid grid-cols-2 gap-3.5">
            <label className="block col-span-2 sm:col-span-1">
              <span className="text-xs font-medium text-slate-700">Patient name *</span>
              <input
                required
                type="text"
                value={billForm.patientName}
                onChange={(e) => setBillForm({ ...billForm, patientName: e.target.value })}
                className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
              />
            </label>
            <label className="block col-span-2 sm:col-span-1">
              <span className="text-xs font-medium text-slate-700">Amount ($)</span>
              <input
                type="number"
                step="0.01"
                value={billForm.amount}
                onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })}
                className="mt-1 w-full h-9 px-3 text-sm font-mono bg-white border border-slate-200 rounded-md"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Inquiry category</span>
            <select
              value={billForm.category}
              onChange={(e) =>
                setBillForm({ ...billForm, category: e.target.value as BillingInquiry['category'] })
              }
              className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
            >
              <option value="Statement Question">Statement Question</option>
              <option value="Copay Dispute">Copay Dispute</option>
              <option value="Claim Denial">Claim Denial</option>
              <option value="Payment Plan">Payment Plan</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Subject *</span>
            <input
              required
              type="text"
              value={billForm.subject}
              onChange={(e) => setBillForm({ ...billForm, subject: e.target.value })}
              className="mt-1 w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Details</span>
            <textarea
              rows={3}
              value={billForm.details}
              onChange={(e) => setBillForm({ ...billForm, details: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewBillOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
            >
              Save Inquiry
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
