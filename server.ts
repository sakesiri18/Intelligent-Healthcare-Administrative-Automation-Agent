import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface RedactionEntry {
  token: string;
  label: string;
  original: string;
}

interface RedactionResult {
  sanitizedText: string;
  entries: RedactionEntry[];
  count: number;
}

function redactSensitiveText(input: string, enabled: boolean): RedactionResult {
  if (!enabled || !input) {
    return { sanitizedText: input, entries: [], count: 0 };
  }

  let text = input;
  const entries: RedactionEntry[] = [];
  const counters: Record<string, number> = {};

  const maskPattern = (regex: RegExp, prefix: string, label: string) => {
    text = text.replace(regex, (match) => {
      const existing = entries.find((e) => e.original === match);
      if (existing) return existing.token;
      counters[prefix] = (counters[prefix] || 0) + 1;
      const token = `[${prefix}_${counters[prefix]}]`;
      entries.push({ token, label, original: match });
      return token;
    });
  };

  // SSN pattern
  maskPattern(/\b\d{3}-\d{2}-\d{4}\b/g, 'SSN', 'Social Security Number');
  // Payment card patterns
  maskPattern(/\b(?:\d{4}[-\s]?){3}\d{4}\b/g, 'CARD', 'Card Number');
  // Email addresses
  maskPattern(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL', 'Email Address');
  // US/Intl phone numbers
  maskPattern(/(?:\+1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, 'PHONE', 'Phone Number');
  // Explicit policy / member IDs labeled in text
  maskPattern(
    /\b(?:Policy|Member|Subscriber|Acct|Account|MRN)\s*(?:#|ID|No\.?|:)?\s*([A-Z0-9-]{6,18})\b/gi,
    'POLICY_ID',
    'Identifier'
  );

  return {
    sanitizedText: text,
    entries,
    count: entries.length,
  };
}

function rehydrateTokens(value: string, entries: RedactionEntry[]): string {
  let out = value;
  for (const entry of entries) {
    out = out.split(entry.token).join(entry.original);
  }
  return out;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('API key not valid')) {
    return {
      status: 400,
      message: 'Gemini API key is invalid. Please check your key in Settings > Secrets.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Permission denied by the Gemini API. Please check your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota reached. Please retry in a moment.',
    };
  }
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw || 'Failed to process request with AI assistant.' };
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to run AI workflows.',
    });
    return false;
  }
  return true;
}

async function runStructuredInteraction(params: {
  systemInstruction: string;
  input:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      >;
  schema: Record<string, unknown>;
}) {
  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    system_instruction: params.systemInstruction,
    input: params.input,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI service returned an empty response.');
  }
  return JSON.parse(text);
}

const app = express();
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, model: MODEL_NAME, stateless: true });
});

app.post('/api/ai/parse-intake', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const redactPii = req.body?.redactPii !== false;
    const attachment = req.body?.attachment as
      | { mimeType?: string; data?: string; fileName?: string }
      | undefined;

    if (!rawText && !attachment?.data) {
      res.status(400).json({ error: 'Provide intake notes or attach an image/PDF document.' });
      return;
    }

    const redaction = redactSensitiveText(rawText, redactPii);

    const promptText =
      'Extract structured healthcare patient registration fields from the intake content below. ' +
      'If placeholder tokens like [PHONE_1], [EMAIL_1], [POLICY_ID_1], or [SSN_1] appear, preserve them verbatim in the corresponding extracted fields. ' +
      'Never fabricate missing values; use empty strings for missing optional fields. Flag any missing essential details or clinical/administrative warnings for human review.\n\n' +
      (redaction.sanitizedText || 'See attached document.');

    const input =
      attachment?.data && attachment?.mimeType
        ? [
            {
              type: (attachment.mimeType === 'application/pdf' ? 'document' : 'image') as
                | 'document'
                | 'image',
              mime_type: attachment.mimeType,
              data: attachment.data,
            },
            { type: 'text' as const, text: promptText },
          ]
        : promptText;

    const result = await runStructuredInteraction({
      systemInstruction:
        'You are MediAdmin AI, a HIPAA-conscious healthcare administrative intake assistant. You prepare structured patient registration drafts strictly for human staff verification. Do not provide medical diagnoses.',
      input,
      schema: {
        type: 'object',
        properties: {
          fullName: { type: 'string' },
          dateOfBirth: { type: 'string', description: 'YYYY-MM-DD if known, else empty string' },
          phone: { type: 'string' },
          email: { type: 'string' },
          insuranceProvider: { type: 'string' },
          policyNumber: { type: 'string' },
          department: {
            type: 'string',
            description: 'e.g. Primary Care, Cardiology, Orthopedics, Pediatrics, Dermatology, Neurology',
          },
          preferredProvider: { type: 'string' },
          visitReason: { type: 'string' },
          urgency: { type: 'string', enum: ['Routine', 'Soon', 'Urgent'] },
          allergiesOrNotes: { type: 'string' },
          missingFields: { type: 'array', items: { type: 'string' } },
          reviewFlags: { type: 'array', items: { type: 'string' } },
          summary: { type: 'string' },
        },
        required: [
          'fullName',
          'dateOfBirth',
          'phone',
          'email',
          'insuranceProvider',
          'policyNumber',
          'department',
          'visitReason',
          'urgency',
          'missingFields',
          'reviewFlags',
          'summary',
        ],
      },
    });

    // Rehydrate masked tokens only inside the returned local draft fields for authorized staff review
    if (redactPii && redaction.entries.length > 0) {
      for (const key of ['phone', 'email', 'policyNumber', 'allergiesOrNotes', 'summary']) {
        if (typeof result[key] === 'string') {
          result[key] = rehydrateTokens(result[key], redaction.entries);
        }
      }
    }

    res.json({
      draft: result,
      privacy: {
        redactionApplied: redactPii,
        redactionCount: redaction.count,
        redactedTypes: [...new Set(redaction.entries.map((e) => e.label))],
        sanitizedPreview: redaction.sanitizedText,
        stateless: true,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/draft-reminder', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const {
      patientFirstName,
      department,
      provider,
      date,
      time,
      visitType,
      prepNotes,
      channel,
      includeClinicalDetail,
    } = req.body ?? {};

    if (!date || !time || !department) {
      res.status(400).json({ error: 'Appointment department, date, and time are required.' });
      return;
    }

    const privacyRule = includeClinicalDetail
      ? 'Keep preparation instructions concise and respectful.'
      : 'STRICT MINIMUM-NECESSARY PRIVACY: Do NOT mention diagnoses, symptoms, or sensitive clinical details in the SMS or email subject line. Refer only to the appointment date, time, clinic name, and general check-in instructions.';

    const redaction = redactSensitiveText(String(prepNotes || ''), true);

    const result = await runStructuredInteraction({
      systemInstruction:
        'You are MediAdmin AI drafting courteous, plain-language healthcare appointment reminders for human review before sending. Keep SMS under 160 characters when possible. Never include unverified clinical advice.',
      input:
        `Clinic: Harborview Outpatient Clinic\n` +
        `Patient first name: ${String(patientFirstName || 'Patient')}\n` +
        `Department: ${String(department)}\n` +
        `Provider: ${String(provider || 'Care Team')}\n` +
        `Date: ${String(date)} at ${String(time)}\n` +
        `Visit format: ${String(visitType || 'In-person')}\n` +
        `Preferred channel: ${String(channel || 'SMS & Email')}\n` +
        `Administrative prep notes: ${redaction.sanitizedText || 'Arrive 15 minutes early with photo ID and insurance card.'}\n\n` +
        `Rule: ${privacyRule}`,
      schema: {
        type: 'object',
        properties: {
          smsDraft: { type: 'string' },
          emailSubject: { type: 'string' },
          emailBody: { type: 'string' },
          privacyCheckNote: { type: 'string' },
          checklist: { type: 'array', items: { type: 'string' } },
        },
        required: ['smsDraft', 'emailSubject', 'emailBody', 'privacyCheckNote', 'checklist'],
      },
    });

    res.json({
      reminder: result,
      privacy: {
        redactionApplied: true,
        redactionCount: redaction.count,
        stateless: true,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/analyze-admin', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const { kind, subject, details, payerOrCategory, amount, status, redactPii } = req.body ?? {};
    const shouldRedact = redactPii !== false;

    if (!subject && !details) {
      res.status(400).json({ error: 'Case subject or details are required.' });
      return;
    }

    const combinedText = `Case Type: ${String(kind || 'Billing Inquiry')}\nCategory/Payer: ${String(payerOrCategory || 'N/A')}\nCurrent Status: ${String(status || 'Open')}\nAmount: ${String(amount || 'N/A')}\nSubject: ${String(subject || '')}\nDetails: ${String(details || '')}`;
    const redaction = redactSensitiveText(combinedText, shouldRedact);

    const result = await runStructuredInteraction({
      systemInstruction:
        'You are MediAdmin AI supporting healthcare insurance verification and billing coordinators. Draft accurate, empathetic, policy-safe responses and administrative verification checklists. Do not give legal advice or promise insurance coverage approvals. All outputs require human supervisor sign-off.',
      input:
        'Analyze this healthcare administrative case, identify required documentation or follow-up steps, and draft a clear outbound response.\n\n' +
        redaction.sanitizedText,
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          riskLevel: { type: 'string', enum: ['Low', 'Medium', 'High'] },
          missingDocuments: { type: 'array', items: { type: 'string' } },
          recommendedSteps: { type: 'array', items: { type: 'string' } },
          draftResponse: { type: 'string' },
          escalationNote: { type: 'string' },
        },
        required: [
          'summary',
          'riskLevel',
          'missingDocuments',
          'recommendedSteps',
          'draftResponse',
          'escalationNote',
        ],
      },
    });

    if (shouldRedact && redaction.entries.length > 0) {
      result.draftResponse = rehydrateTokens(result.draftResponse, redaction.entries);
      result.summary = rehydrateTokens(result.summary, redaction.entries);
    }

    res.json({
      analysis: result,
      privacy: {
        redactionApplied: shouldRedact,
        redactionCount: redaction.count,
        redactedTypes: [...new Set(redaction.entries.map((e) => e.label))],
        stateless: true,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/classify-document', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'Uploaded Document';
    const redactPii = req.body?.redactPii !== false;
    const attachment = req.body?.attachment as
      | { mimeType?: string; data?: string }
      | undefined;

    if (!rawText && !attachment?.data) {
      res.status(400).json({ error: 'Provide document text or upload an image/PDF file.' });
      return;
    }

    const redaction = redactSensitiveText(rawText, redactPii);
    const promptText =
      `File name: ${fileName}\n` +
      'Classify this healthcare administrative document, summarize its administrative purpose without reproducing sensitive identifiers, identify the best routing queue, extract non-sensitive key fields, and note any missing signatures/dates/fields for human review.\n\n' +
      (redaction.sanitizedText || 'Analyze the attached document image/PDF.');

    const input =
      attachment?.data && attachment?.mimeType
        ? [
            {
              type: (attachment.mimeType === 'application/pdf' ? 'document' : 'image') as
                | 'document'
                | 'image',
              mime_type: attachment.mimeType,
              data: attachment.data,
            },
            { type: 'text' as const, text: promptText },
          ]
        : promptText;

    const result = await runStructuredInteraction({
      systemInstruction:
        'You are MediAdmin AI handling administrative document intake and classification. Never invent clinical findings. Flag incomplete forms, missing signatures, or mismatched dates for human review.',
      input,
      schema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: [
              'Referral',
              'Insurance Card',
              'Prior Auth',
              'Consent Form',
              'Lab Requisition',
              'Billing Notice',
              'Other',
            ],
          },
          routingQueue: {
            type: 'string',
            enum: [
              'Intake & Registration',
              'Scheduling Team',
              'Insurance & Authorizations',
              'Billing Desk',
              'Records & Compliance',
            ],
          },
          summary: { type: 'string' },
          extractedPatientHint: { type: 'string' },
          documentDate: { type: 'string' },
          keyFields: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
              },
              required: ['label', 'value'],
            },
          },
          missingItems: { type: 'array', items: { type: 'string' } },
          sensitivityLevel: { type: 'string', enum: ['Standard', 'Confidential', 'Restricted'] },
          reviewNote: { type: 'string' },
        },
        required: [
          'category',
          'routingQueue',
          'summary',
          'extractedPatientHint',
          'documentDate',
          'keyFields',
          'missingItems',
          'sensitivityLevel',
          'reviewNote',
        ],
      },
    });

    res.json({
      classification: result,
      privacy: {
        redactionApplied: redactPii,
        redactionCount: redaction.count,
        redactedTypes: [...new Set(redaction.entries.map((e) => e.label))],
        stateless: true,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

app.post('/api/ai/route-task', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const redactPii = req.body?.redactPii !== false;

    if (!rawText) {
      res.status(400).json({ error: 'Enter an administrative note or request to coordinate.' });
      return;
    }

    const redaction = redactSensitiveText(rawText, redactPii);

    const result = await runStructuredInteraction({
      systemInstruction:
        'You are MediAdmin AI, a healthcare administrative coordinator agent. Triage incoming administrative messages into the right workflow, draft a clear supervised action item, and include a concise human verification checklist. Do not provide medical advice.',
      input:
        'Triage and coordinate this incoming healthcare administrative request:\n\n' +
        redaction.sanitizedText,
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          workflow: {
            type: 'string',
            enum: ['registration', 'appointment', 'reminder', 'insurance', 'billing', 'document'],
          },
          priority: { type: 'string', enum: ['Low', 'Normal', 'High'] },
          summary: { type: 'string' },
          proposedAction: { type: 'string' },
          draftContent: { type: 'string' },
          checklist: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'title',
          'workflow',
          'priority',
          'summary',
          'proposedAction',
          'draftContent',
          'checklist',
        ],
      },
    });

    if (redactPii && redaction.entries.length > 0) {
      result.draftContent = rehydrateTokens(result.draftContent, redaction.entries);
      result.summary = rehydrateTokens(result.summary, redaction.entries);
    }

    res.json({
      task: result,
      privacy: {
        redactionApplied: redactPii,
        redactionCount: redaction.count,
        redactedTypes: [...new Set(redaction.entries.map((e) => e.label))],
        sanitizedPreview: redaction.sanitizedText,
        stateless: true,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(503).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediAdmin AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
