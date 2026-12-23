export function maskEmail(email: string, masked: boolean): string {
  if (!masked || !email) return email;
  const parts = email.split('@');
  if (parts.length !== 2) return '••••';
  const [local, domain] = parts;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}•••@${domain}`;
}

export function maskPhone(phone: string, masked: boolean): string {
  if (!masked || !phone) return phone;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '•••-••••';
  return `(•••) •••-${digits.slice(-4)}`;
}

export function maskPolicy(policy: string, masked: boolean): string {
  if (!masked || !policy) return policy;
  if (policy.length <= 4) return '••••';
  return `••••-${policy.slice(-4)}`;
}

export function maskDob(dob: string, masked: boolean): string {
  if (!masked || !dob) return dob;
  const year = dob.slice(0, 4);
  if (/^\d{4}$/.test(year)) {
    return `${year}-••-••`;
  }
  return '••••-••-••';
}

export interface ClientRedactionPreview {
  sanitized: string;
  count: number;
  labels: string[];
}

export function previewRedaction(input: string, enabled: boolean): ClientRedactionPreview {
  if (!enabled || !input) {
    return { sanitized: input, count: 0, labels: [] };
  }
  let text = input;
  let count = 0;
  const labels = new Set<string>();

  const apply = (regex: RegExp, tokenPrefix: string, label: string) => {
    let idx = 0;
    text = text.replace(regex, () => {
      idx += 1;
      count += 1;
      labels.add(label);
      return `[${tokenPrefix}_${idx}]`;
    });
  };

  apply(/\b\d{3}-\d{2}-\d{4}\b/g, 'SSN', 'SSN');
  apply(/\b(?:\d{4}[-\s]?){3}\d{4}\b/g, 'CARD', 'Card');
  apply(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL', 'Email');
  apply(/(?:\+1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, 'PHONE', 'Phone');
  apply(
    /\b(?:Policy|Member|Subscriber|Acct|Account|MRN)\s*(?:#|ID|No\.?|:)?\s*([A-Z0-9-]{6,18})\b/gi,
    'POLICY_ID',
    'Policy/MRN'
  );

  return { sanitized: text, count, labels: [...labels] };
}

export function formatShortDate(isoOrDate: string): string {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTimeAgo(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(amount);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, rows: Record<string, string | number>[]): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
